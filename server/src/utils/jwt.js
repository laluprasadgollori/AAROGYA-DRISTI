import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const issuer = 'aarogya-drishti-api';
const audience = 'aarogya-drishti-client';

export function signAccessToken(user, sessionId) {
  return jwt.sign(
    { sub: String(user._id), sid: String(sessionId), role: user.role, typ: 'access' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL, issuer, audience },
  );
}

export function signRefreshToken(user, sessionId) {
  return jwt.sign(
    { sub: String(user._id), sid: String(sessionId), typ: 'refresh' },
    env.JWT_REFRESH_SECRET,
    { expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`, issuer, audience },
  );
}

export function signMfaChallenge(user, purpose = 'mfa') {
  return jwt.sign({ sub: String(user._id), typ: purpose }, env.JWT_ACCESS_SECRET, {
    expiresIn: '5m',
    issuer,
    audience,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer, audience });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET, { issuer, audience });
}
