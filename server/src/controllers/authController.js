import { env } from '../config/env.js';
import { AuditLog } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  getActiveSessions,
  login,
  registerPatient,
  requestPasswordReset,
  resetPassword,
  revokeOwnedSession,
  rotateRefreshToken,
  setupMfa,
  updatePassword,
  verifyMfa,
} from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { areDemoAccountsEnabled, demoAccounts } from '../config/demoAccounts.js';

const cookieName = 'aarogya_refresh';
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
};

function setRefreshCookie(res, token) {
  res.cookie(cookieName, token, cookieOptions);
}

function clearRefreshCookie(res) {
  res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined });
}

function sendAuthenticatedResponse(res, result) {
  setRefreshCookie(res, result.refreshToken);
  const response = { ...result };
  delete response.refreshToken;
  delete response.session;
  return res.json(response);
}

export const register = asyncHandler(async (req, res) => {
  const { user, patient } = await registerPatient(req.body, req);
  res.status(201).json({
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
    patient: { id: String(patient._id), patientCode: patient.patientCode },
    message: 'Your account is ready. Sign in to continue.',
  });
});

export const signIn = asyncHandler(async (req, res) => {
  const result = await login(req.body, req);
  if (result.mfaRequired) return res.json(result);
  return sendAuthenticatedResponse(res, result);
});

export const getDemoAccounts = asyncHandler(async (_req, res) => {
  if (!areDemoAccountsEnabled()) {
    throw new HttpError(404, 'Demo accounts are not enabled.', 'NOT_FOUND');
  }
  res.set('Cache-Control', 'no-store').json({
    accounts: demoAccounts.map(({ email, password, portal, role }) => ({
      email,
      password,
      portal,
      role,
    })),
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const refreshToken = req.cookies[cookieName];
  if (!refreshToken) {
    throw new HttpError(
      401,
      'Your session expired. Sign in again to continue.',
      'REFRESH_COOKIE_REQUIRED',
    );
  }
  const result = await rotateRefreshToken(refreshToken);
  return sendAuthenticatedResponse(res, result);
});

export const logout = asyncHandler(async (req, res) => {
  if (req.auth?.session) {
    req.auth.session.revokedAt = new Date();
    req.auth.session.revokeReason = 'logout';
    await req.auth.session.save();
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'logout',
      resourceType: 'Authentication',
      resourceId: req.auth.sessionId,
    });
  }
  clearRefreshCookie(res);
  res.json({ message: 'You have been signed out.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await requestPasswordReset(req.body.email, req);
  res.json({
    message: 'If an account matches that email, reset instructions will be sent shortly.',
  });
});

export const resetPasswordHandler = asyncHandler(async (req, res) => {
  await resetPassword(req.body.token, req.body.password, req);
  clearRefreshCookie(res);
  res.json({ message: 'Your password has been reset. Sign in with your new password.' });
});

export const setupMfaHandler = asyncHandler(async (req, res) => {
  res.json(await setupMfa(req.body.setupToken, req));
});

export const verifyMfaHandler = asyncHandler(async (req, res) => {
  const result = await verifyMfa(req.body.challengeToken, req.body.code, req);
  return sendAuthenticatedResponse(res, result);
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({
    user: {
      id: String(req.user._id),
      name: req.user.name,
      email: req.user.email,
      phone: req.user.phone,
      role: req.user.role,
      doctorType: req.user.doctorType,
      hospitalRef: req.user.hospitalRef ? String(req.user.hospitalRef) : undefined,
      mfaEnabled: req.user.mfaEnabled,
      mustChangePassword: req.user.mustChangePassword,
      demoSession: req.auth.demoSession,
    },
  });
});

export const patchMe = asyncHandler(async (req, res) => {
  if (req.body.name !== undefined) req.user.name = req.body.name;
  if (req.body.phone !== undefined) req.user.phone = req.body.phone;
  await req.user.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'UserProfile',
    resourceId: req.user._id,
  });
  res.json({
    user: {
      id: String(req.user._id),
      name: req.user.name,
      email: req.user.email,
      phone: req.user.phone,
      role: req.user.role,
    },
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  await updatePassword(req.user, req.body.currentPassword, req.body.newPassword, req);
  clearRefreshCookie(res);
  res.json({ message: 'Password changed. Sign in again with your new password.' });
});

export const listSessions = asyncHandler(async (req, res) => {
  const sessions = await getActiveSessions(req.user._id, req.auth.sessionId);
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'AuthSession',
    metadata: { recordsCount: sessions.length },
  });
  res.json({ sessions });
});

export const getLoginHistory = asyncHandler(async (req, res) => {
  const entries = await AuditLog.find({
    actorRef: req.user._id,
    action: { $in: ['login', 'failed_login', 'logout'] },
  })
    .select('action result occurredAt ipAddress userAgent')
    .sort({ occurredAt: -1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'LoginHistory',
    metadata: { recordsCount: entries.length },
  });
  res.json({ entries });
});

export const deleteSession = asyncHandler(async (req, res) => {
  await revokeOwnedSession(req.params.id, req.user._id, req);
  res.status(204).end();
});
