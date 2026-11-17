import mongoose from 'mongoose';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AuthSession } from '../models/AuthSession.js';
import { CareAssignment } from '../models/CareAssignment.js';
import { Hospital } from '../models/Hospital.js';
import { DoctorProfile } from '../models/DoctorProfile.js';
import { Patient, createPatientDuplicateHash } from '../models/Patient.js';
import { User } from '../models/User.js';
import { sendPasswordResetEmail } from './emailService.js';
import { writeAuditLog } from './auditService.js';
import { encryptMfaSecret, decryptMfaSecret } from '../utils/mfaCrypto.js';
import {
  signAccessToken,
  signMfaChallenge,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../utils/jwt.js';
import {
  constantTimeStringEqual,
  createOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from '../utils/passwords.js';
import { HttpError } from '../utils/httpError.js';
import { encryptData } from './encryptedDataService.js';
import { areDemoAccountsEnabled, getDemoAccount } from '../config/demoAccounts.js';

const LOCK_THRESHOLD = 5;
const LOCK_MINUTES = 15;

function safeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    doctorType: user.doctorType,
    hospitalRef: user.hospitalRef ? String(user.hospitalRef) : undefined,
    mfaEnabled: user.mfaEnabled,
    mustChangePassword: user.mustChangePassword,
  };
}

function backupCodeHashes(codes) {
  return codes.map((code) => hashOpaqueToken(code));
}

function consumeBackupCode(user, code) {
  const candidate = hashOpaqueToken(code.replace(/[\s-]/g, '').toUpperCase());
  const index = user.mfaBackupCodeHashes.findIndex((hash) =>
    constantTimeStringEqual(hash, candidate),
  );
  if (index < 0) return false;
  user.mfaBackupCodeHashes.splice(index, 1);
  return true;
}

export async function registerPatient(input, req) {
  const passwordHash = await hashPassword(input.password);
  const user = new User({
    name: input.name,
    email: input.email,
    phone: input.phone,
    role: 'patient',
    passwordHash,
  });

  try {
    await user.save();
    const patientData = {
      name: input.name,
      dob: input.dob,
      age: input.age,
      sex: input.sex,
      phone: input.phone,
      village: input.village,
      habitation: input.habitation,
      gramPanchayat: input.gramPanchayat,
      mandal: input.mandal,
      phc: input.phc,
      district: input.district,
      state: input.state,
      pinCode: input.pinCode,
      emergencyContact: input.emergencyContact,
      allergies: input.allergies ? encryptData(input.allergies) : undefined,
      medicalHistory: input.medicalHistory ? encryptData(input.medicalHistory) : undefined,
      userRef: user._id,
      createdBy: user._id,
    };
    const patient = await Patient.create({
      ...patientData,
      duplicateDetectionHash: createPatientDuplicateHash(patientData),
    });
    await writeAuditLog({
      req,
      actor: user,
      action: 'create',
      resourceType: 'PatientRegistration',
      resourceId: patient._id,
    });
    return { user, patient };
  } catch (error) {
    await Patient.deleteOne({ userRef: user._id }).catch(() => {});
    await User.deleteOne({ _id: user._id }).catch(() => {});
    if (error?.code === 11000) {
      throw new HttpError(
        409,
        'An account with that email already exists. Sign in or use another email.',
        'EMAIL_IN_USE',
      );
    }
    throw error;
  }
}

export async function recordFailedLogin(user, req, reasonCode) {
  let actor;
  if (user && reasonCode !== 'account_locked') {
    actor = await User.findByIdAndUpdate(
      user._id,
      { $inc: { failedLoginAttempts: 1 } },
      { new: true },
    ).select('role failedLoginAttempts');
    if (actor?.failedLoginAttempts >= LOCK_THRESHOLD) {
      await User.updateOne(
        { _id: actor._id },
        { $set: { lockUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) } },
      );
    }
  } else if (user) {
    actor = user;
  }

  await writeAuditLog({
    req,
    actor,
    action: 'failed_login',
    resourceType: 'Authentication',
    resourceId: user?._id,
    reasonCode,
  });
}

async function createSession(user, req, { isDemoSession = false } = {}) {
  const sessionObjectId = new mongoose.Types.ObjectId();
  const refreshToken = signRefreshToken(user, sessionObjectId);
  const now = new Date();
  const session = await AuthSession.create({
    _id: sessionObjectId,
    userRef: user._id,
    refreshTokenHash: hashOpaqueToken(refreshToken),
    createdAt: now,
    lastActivityAt: now,
    expiresAt: new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    isDemoSession,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });

  return { session, accessToken: signAccessToken(user, session._id), refreshToken };
}

export async function login(input, req) {
  const demoAccount = getDemoAccount(input.email);
  const user = await User.findOne({ email: input.email }).select(
    '+passwordHash +failedLoginAttempts +lockUntil +mfaSecret +mfaBackupCodeHashes',
  );

  if (
    demoAccount &&
    (!areDemoAccountsEnabled() || !user?.isSynthetic || user.role !== demoAccount.role)
  ) {
    await recordFailedLogin(user, req, 'demo_account_disabled');
    throw new HttpError(
      401,
      'Email or password is incorrect. Check your details and try again.',
      'INVALID_CREDENTIALS',
    );
  }

  if (!user || !user.isActive) {
    await recordFailedLogin(user, req, 'invalid_credentials');
    throw new HttpError(
      401,
      'Email or password is incorrect. Check your details and try again.',
      'INVALID_CREDENTIALS',
    );
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    await recordFailedLogin(user, req, 'account_locked');
    throw new HttpError(
      423,
      'This account is temporarily locked. Wait 15 minutes or contact support.',
      'ACCOUNT_LOCKED',
    );
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    await recordFailedLogin(user, req, 'invalid_credentials');
    throw new HttpError(
      401,
      'Email or password is incorrect. Check your details and try again.',
      'INVALID_CREDENTIALS',
    );
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;

  if (!demoAccount && ['doctor', 'hospital_admin', 'super_admin'].includes(user.role)) {
    await user.save();
    const purpose = user.mfaEnabled ? 'mfa' : 'mfa_setup';
    return {
      mfaRequired: true,
      mfaSetupRequired: !user.mfaEnabled,
      challengeToken: signMfaChallenge(user, purpose),
    };
  }

  await user.save();
  const tokens = await createSession(user, req, { isDemoSession: Boolean(demoAccount) });
  await writeAuditLog({
    req,
    actor: user,
    action: 'login',
    resourceType: 'Authentication',
    resourceId: tokens.session._id,
  });

  return { ...tokens, user: safeUser(user), demoSession: Boolean(demoAccount) };
}

export async function setupMfa(setupToken, req) {
  let claims;
  try {
    claims = verifyAccessToken(setupToken);
  } catch {
    throw new HttpError(
      401,
      'Your MFA setup session expired. Sign in again to continue.',
      'MFA_CHALLENGE_EXPIRED',
    );
  }
  if (claims.typ !== 'mfa_setup') {
    throw new HttpError(
      401,
      'This token cannot start MFA setup. Sign in again.',
      'INVALID_MFA_CHALLENGE',
    );
  }

  const user = await User.findById(claims.sub).select('+pendingMfaSecret');
  if (!user || !['doctor', 'hospital_admin', 'super_admin'].includes(user.role)) {
    throw new HttpError(403, 'MFA setup is not available for this account.', 'FORBIDDEN');
  }

  let setupUser = user;
  if (!user.pendingMfaSecret) {
    setupUser =
      (await User.findOneAndUpdate(
        { _id: user._id, pendingMfaSecret: { $exists: false } },
        { $set: { pendingMfaSecret: encryptMfaSecret(authenticator.generateSecret()) } },
        { new: true },
      ).select('+pendingMfaSecret')) || (await User.findById(user._id).select('+pendingMfaSecret'));
  }
  if (!setupUser?.pendingMfaSecret) {
    throw new HttpError(
      500,
      'MFA setup could not be started. Sign in again and retry.',
      'MFA_SETUP_FAILED',
    );
  }
  const secret = decryptMfaSecret(setupUser.pendingMfaSecret);

  const provisioningUri = authenticator.keyuri(user.email, env.MFA_ISSUER, secret);
  const qrCodeDataUrl = await QRCode.toDataURL(provisioningUri);
  await writeAuditLog({
    req,
    actor: user,
    action: 'update',
    resourceType: 'MfaSetup',
    resourceId: user._id,
  });
  return { qrCodeDataUrl, manualEntryKey: secret, setupToken };
}

export async function verifyMfa(challengeToken, code, req) {
  let claims;
  try {
    claims = verifyAccessToken(challengeToken);
  } catch {
    throw new HttpError(
      401,
      'Your MFA challenge expired. Sign in again to continue.',
      'MFA_CHALLENGE_EXPIRED',
    );
  }
  if (!['mfa', 'mfa_setup'].includes(claims.typ)) {
    throw new HttpError(
      401,
      'This token cannot verify MFA. Sign in again.',
      'INVALID_MFA_CHALLENGE',
    );
  }

  const user = await User.findById(claims.sub)
    .select('+mfaSecret +pendingMfaSecret +mfaBackupCodeHashes')
    .where({ isActive: true });
  if (!user)
    throw new HttpError(401, 'This account is unavailable. Sign in again.', 'ACCOUNT_UNAVAILABLE');

  const isEnrollment = claims.typ === 'mfa_setup' && !user.mfaEnabled;
  const encryptedSecret = isEnrollment ? user.pendingMfaSecret : user.mfaSecret;
  if (!encryptedSecret) {
    throw new HttpError(
      401,
      'MFA setup is incomplete. Sign in again to restart setup.',
      'MFA_SETUP_INCOMPLETE',
    );
  }

  const secret = decryptMfaSecret(encryptedSecret);
  let valid = /^\d{6}$/.test(code) && authenticator.check(code, secret);
  if (!valid && !isEnrollment) valid = consumeBackupCode(user, code);
  if (!valid) {
    await recordFailedLogin(user, req, 'invalid_mfa');
    throw new HttpError(
      401,
      'That verification code is invalid. Check it and try again.',
      'INVALID_MFA_CODE',
    );
  }

  let backupCodes;
  if (isEnrollment) {
    backupCodes = Array.from({ length: 10 }, () => randomBytes(5).toString('hex').toUpperCase());
    user.mfaSecret = user.pendingMfaSecret;
    user.pendingMfaSecret = undefined;
    user.mfaEnabled = true;
    user.mfaBackupCodeHashes = backupCodeHashes(backupCodes);
  }
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();

  const tokens = await createSession(user, req);
  await writeAuditLog({
    req,
    actor: user,
    action: isEnrollment ? 'update' : 'login',
    resourceType: isEnrollment ? 'MfaSetup' : 'Authentication',
    resourceId: isEnrollment ? user._id : tokens.session._id,
  });
  return { ...tokens, user: safeUser(user), backupCodes };
}

export async function rotateRefreshToken(rawToken) {
  let claims;
  try {
    claims = verifyRefreshToken(rawToken);
  } catch {
    throw new HttpError(
      401,
      'Your session expired. Sign in again to continue.',
      'INVALID_REFRESH_TOKEN',
    );
  }

  const session = await AuthSession.findOne({
    _id: claims.sid,
    userRef: claims.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  }).select('+refreshTokenHash');

  if (!session || !constantTimeStringEqual(session.refreshTokenHash, hashOpaqueToken(rawToken))) {
    if (claims.sid) {
      await AuthSession.updateMany(
        { userRef: claims.sub, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'refresh_reuse' } },
      );
    }
    throw new HttpError(
      401,
      'Your session is no longer valid. Sign in again.',
      'INVALID_REFRESH_TOKEN',
    );
  }

  const idleExpiry =
    session.lastActivityAt.getTime() + env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;
  if (idleExpiry <= Date.now()) {
    session.revokedAt = new Date();
    session.revokeReason = 'idle_timeout';
    await session.save();
    throw new HttpError(
      401,
      'You were signed out after inactivity. Sign in again.',
      'SESSION_IDLE_TIMEOUT',
    );
  }

  const user = await User.findById(claims.sub);
  if (!user || !user.isActive) {
    throw new HttpError(
      401,
      'This account is unavailable. Contact support.',
      'ACCOUNT_UNAVAILABLE',
    );
  }

  const refreshToken = signRefreshToken(user, session._id);
  session.refreshTokenHash = hashOpaqueToken(refreshToken);
  session.lastActivityAt = new Date();
  await session.save();
  return {
    session,
    refreshToken,
    accessToken: signAccessToken(user, session._id),
    user: safeUser(user),
    demoSession: session.isDemoSession === true,
  };
}

export async function revokeSession(session, req, reason = 'logout') {
  if (!session || session.revokedAt) return;
  session.revokedAt = new Date();
  session.revokeReason = reason;
  await session.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'logout',
    resourceType: 'Authentication',
    resourceId: session._id,
  });
}

export async function requestPasswordReset(email, req) {
  const user = await User.findOne({ email, isActive: true });
  if (!user) return;

  const token = createOpaqueToken();
  user.passwordResetTokenHash = hashOpaqueToken(token);
  user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();
  try {
    const sent = await sendPasswordResetEmail(user.email, token);
    if (!sent) req.log?.warn({ requestId: req.id }, 'Password reset delivery is not configured');
  } catch (error) {
    req.log?.error({ err: error, requestId: req.id }, 'Password reset email delivery failed');
  }
}

export async function resetPassword(token, password, req) {
  const tokenHash = hashOpaqueToken(token);
  const user = await User.findOneAndUpdate(
    {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      isActive: true,
    },
    {
      $set: {
        passwordHash: await hashPassword(password),
        failedLoginAttempts: 0,
      },
      $unset: {
        passwordResetTokenHash: '',
        passwordResetExpiresAt: '',
        lockUntil: '',
      },
    },
    { new: true, runValidators: true },
  );
  if (!user) {
    throw new HttpError(
      400,
      'This reset link is invalid or expired. Request a new one and try again.',
      'INVALID_RESET_TOKEN',
    );
  }

  await AuthSession.updateMany(
    { userRef: user._id, revokedAt: null },
    { $set: { revokedAt: new Date(), revokeReason: 'password_reset' } },
  );
  await writeAuditLog({
    req,
    actor: user,
    action: 'password_change',
    resourceType: 'Authentication',
    resourceId: user._id,
    reasonCode: 'password_reset',
  });
}

export async function createStaffAccount(input, admin, req) {
  const isSuperAdmin = admin.role === 'super_admin';
  if (
    !isSuperAdmin &&
    !['doctor', 'health_worker', 'navigator', 'hospital_admin'].includes(input.role)
  ) {
    throw new HttpError(
      403,
      'Hospital administrators can create only staff assigned to their hospital.',
      'HOSPITAL_ROLE_FORBIDDEN',
    );
  }
  const targetHospitalId = isSuperAdmin ? input.hospitalRef : admin.hospitalRef;
  if (input.role === 'doctor' && !targetHospitalId) {
    throw new HttpError(400, 'Select a hospital for the doctor account.', 'HOSPITAL_REQUIRED');
  }
  if (
    !isSuperAdmin &&
    input.hospitalRef &&
    String(input.hospitalRef) !== String(admin.hospitalRef)
  ) {
    throw new HttpError(
      403,
      'You can create staff only for your own hospital.',
      'HOSPITAL_SCOPE_FORBIDDEN',
    );
  }
  if (targetHospitalId) {
    const hospital = await Hospital.findOne({ _id: targetHospitalId, isActive: true }).select(
      '_id',
    );
    if (!hospital)
      throw new HttpError(400, 'Select an active hospital and try again.', 'INVALID_HOSPITAL');
  }

  const temporaryPassword = `${randomBytes(12).toString('base64url')}!A1`;
  const user = new User({
    name: input.name,
    email: input.email,
    phone: input.phone,
    role: input.role,
    doctorType: input.doctorType,
    hospitalRef: targetHospitalId,
    passwordHash: await hashPassword(temporaryPassword),
    mustChangePassword: true,
  });
  await user.save();
  if (user.role === 'doctor') {
    try {
      await DoctorProfile.create({
        userRef: user._id,
        doctorType: user.doctorType,
        hospitalRef: targetHospitalId,
        qualification: input.qualification,
        specialities: input.specialities || [],
        registrationNumber: input.registrationNumber,
        department: input.department,
        experienceYears: input.experienceYears,
        isSynthetic: false,
      });
    } catch (error) {
      await User.deleteOne({ _id: user._id });
      throw error;
    }
  }
  await writeAuditLog({
    req,
    actor: admin,
    action: 'role_change',
    resourceType: 'User',
    resourceId: user._id,
    reasonCode: 'staff_account_created',
    metadata: { targetRole: user.role },
  });
  return { user: safeUser(user), temporaryPassword };
}

export async function updatePassword(user, currentPassword, newPassword, req) {
  const fullUser = await User.findById(user._id).select('+passwordHash');
  if (!fullUser || !(await verifyPassword(currentPassword, fullUser.passwordHash))) {
    throw new HttpError(
      400,
      'Current password is incorrect. Check it and try again.',
      'CURRENT_PASSWORD_INVALID',
    );
  }

  fullUser.passwordHash = await hashPassword(newPassword);
  fullUser.mustChangePassword = false;
  fullUser.failedLoginAttempts = 0;
  fullUser.lockUntil = undefined;
  await fullUser.save();
  await AuthSession.updateMany(
    { userRef: fullUser._id, revokedAt: null },
    { $set: { revokedAt: new Date(), revokeReason: 'password_changed' } },
  );
  await writeAuditLog({
    req,
    actor: fullUser,
    action: 'password_change',
    resourceType: 'Authentication',
    resourceId: fullUser._id,
  });
}

export async function getActiveSessions(userId, currentSessionId) {
  const cutoff = new Date(Date.now() - env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000);
  const sessions = await AuthSession.find({
    userRef: userId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
    lastActivityAt: { $gt: cutoff },
  })
    .sort({ lastActivityAt: -1 })
    .select('createdAt lastActivityAt expiresAt ipAddress userAgent');

  return sessions.map((session) => ({
    id: String(session._id),
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    expiresAt: session.expiresAt,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    current: String(session._id) === String(currentSessionId),
  }));
}

export async function revokeOwnedSession(sessionId, userId, req) {
  const session = await AuthSession.findOne({
    _id: sessionId,
    userRef: userId,
    revokedAt: null,
  });
  if (!session)
    throw new HttpError(
      404,
      'That active session was not found. Refresh the list and try again.',
      'SESSION_NOT_FOUND',
    );
  session.revokedAt = new Date();
  session.revokeReason = 'remote_logout';
  await session.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'logout',
    resourceType: 'Authentication',
    resourceId: session._id,
    reasonCode: 'remote_logout',
  });
}

export async function findAssignedPatient(userId, patientId) {
  return CareAssignment.exists({
    patientRef: patientId,
    assigneeRef: userId,
    status: 'active',
  });
}
