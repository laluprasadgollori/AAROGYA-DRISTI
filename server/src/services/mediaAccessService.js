import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const MAX_LIFETIME_SECONDS = 5 * 60;

function signatureFor(assetId, expiresAt) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`doctor-media:${assetId}:${expiresAt}`)
    .digest('hex');
}

export function createMediaAccessUrl(assetId, now = Date.now()) {
  const expiresAt = Math.floor(now / 1000) + MAX_LIFETIME_SECONDS;
  const signature = signatureFor(String(assetId), expiresAt);
  return {
    url: `/api/v1/doctor/media/${assetId}?expires=${expiresAt}&signature=${signature}`,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}

export function verifyMediaAccess(assetId, expiresAt, signature, now = Date.now()) {
  const parsedExpiry = Number(expiresAt);
  if (
    !Number.isSafeInteger(parsedExpiry) ||
    parsedExpiry <= Math.floor(now / 1000) ||
    parsedExpiry > Math.floor(now / 1000) + MAX_LIFETIME_SECONDS
  ) {
    throw new HttpError(
      403,
      'This media link has expired. Reload the case to request a new link.',
      'MEDIA_LINK_EXPIRED',
    );
  }

  const expected = Buffer.from(signatureFor(String(assetId), parsedExpiry), 'hex');
  const received = Buffer.from(String(signature || ''), 'hex');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new HttpError(
      403,
      'This media link is invalid. Reload the case to request a new link.',
      'INVALID_MEDIA_LINK',
    );
  }
}
