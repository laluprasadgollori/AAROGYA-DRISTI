import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const issuer = 'aarogya-drishti-api';
const audience = 'aarogya-drishti-report-download';

export function createReportDownloadToken(userId, reportId) {
  return jwt.sign(
    { sub: String(userId), rid: String(reportId), typ: 'report_download' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '5m', issuer, audience },
  );
}

export function verifyReportDownloadToken(token) {
  const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer, audience });
  if (claims.typ !== 'report_download' || !claims.sub || !claims.rid) {
    throw new Error('Invalid report download token.');
  }
  return claims;
}
