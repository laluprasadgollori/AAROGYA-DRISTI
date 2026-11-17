import { env } from '../config/env.js';
import { AuthSession } from '../models/AuthSession.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/jwt.js';

export async function authenticate(req, res, next) {
  const authorization = req.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Sign in to continue.',
        requestId: req.id,
      },
    });
  }

  try {
    const claims = verifyAccessToken(authorization.slice(7));
    if (claims.typ !== 'access' || !claims.sid) {
      return res.status(401).json({
        error: {
          code: 'INVALID_ACCESS_TOKEN',
          message: 'Your session is invalid. Sign in again.',
          requestId: req.id,
        },
      });
    }

    const session = await AuthSession.findOne({
      _id: claims.sid,
      userRef: claims.sub,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      return res.status(401).json({
        error: {
          code: 'SESSION_REVOKED',
          message: 'Your session has ended. Sign in again.',
          requestId: req.id,
        },
      });
    }

    const idleCutoff = Date.now() - env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000;
    if (session.lastActivityAt.getTime() <= idleCutoff) {
      session.revokedAt = new Date();
      session.revokeReason = 'idle_timeout';
      await session.save();
      return res.status(401).json({
        error: {
          code: 'SESSION_IDLE_TIMEOUT',
          message: 'You were signed out after inactivity. Sign in again.',
          requestId: req.id,
        },
      });
    }

    const user = await User.findById(claims.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({
        error: {
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'This account is unavailable. Contact support.',
          requestId: req.id,
        },
      });
    }
    const requestPath = `${req.baseUrl}${req.path}`;
    const isPasswordChange =
      req.method === 'POST' && requestPath.endsWith('/users/me/change-password');
    const isLogout = req.method === 'POST' && requestPath.endsWith('/auth/logout');
    const isCurrentUserRead =
      req.method === 'GET' &&
      (requestPath.endsWith('/users/me') || requestPath.endsWith('/auth/me'));
    if (user.mustChangePassword && !isPasswordChange && !isLogout && !isCurrentUserRead) {
      return res.status(403).json({
        error: {
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Change your temporary password to continue.',
          requestId: req.id,
        },
      });
    }

    await AuthSession.updateOne({ _id: session._id }, { $set: { lastActivityAt: new Date() } });
    req.user = user;
    req.auth = {
      sessionId: String(session._id),
      session,
      demoSession: session.isDemoSession === true,
    };
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: {
          code:
            error.name === 'TokenExpiredError' ? 'ACCESS_TOKEN_EXPIRED' : 'INVALID_ACCESS_TOKEN',
          message:
            error.name === 'TokenExpiredError'
              ? 'Your session expired. Sign in again to continue.'
              : 'Your session is invalid. Sign in again.',
          requestId: req.id,
        },
      });
    }
    return next(error);
  }
}
