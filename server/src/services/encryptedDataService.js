import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

function dataEncryptionKey() {
  const configured = env.DATA_ENCRYPTION_KEY || env.REPORT_ENCRYPTION_KEY;
  return createHmac('sha256', Buffer.from(configured, 'hex'))
    .update('aarogya-data-encryption-v1')
    .digest();
}

export function encryptData(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dataEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.');
}

export function decryptData(value) {
  const [encodedIv, encodedTag, encodedCiphertext, ...unexpected] = String(value).split('.');
  if (!encodedIv || !encodedTag || !encodedCiphertext || unexpected.length) {
    throw new Error('Encrypted data has an invalid envelope.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    dataEncryptionKey(),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plaintext);
}
