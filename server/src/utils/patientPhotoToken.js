import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const issuer = 'aarogya-drishti-api';
const audience = 'aarogya-drishti-patient-photo';

export function createPatientPhotoToken(userId, patientId) {
  return jwt.sign(
    { sub: String(userId), pid: String(patientId), typ: 'patient_photo' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '5m', issuer, audience },
  );
}

export function verifyPatientPhotoToken(token) {
  const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer, audience });
  if (claims.typ !== 'patient_photo' || !claims.sub || !claims.pid) {
    throw new Error('Invalid patient photo token.');
  }
  return claims;
}
