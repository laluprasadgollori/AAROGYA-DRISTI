import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

const key = Buffer.from(env.REPORT_ENCRYPTION_KEY, 'hex');

export async function encryptAndStoreReport(contents) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(contents), cipher.final()]);
  const objectKey = `${randomBytes(24).toString('hex')}.enc`;
  const directory = path.resolve(env.REPORT_STORAGE_DIR);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(directory, objectKey),
    Buffer.concat([Buffer.from('ADR1'), iv, cipher.getAuthTag(), encrypted]),
    { flag: 'wx', mode: 0o600 },
  );
  return objectKey;
}

export async function readEncryptedReport(objectKey) {
  if (!/^[a-f\d]{48}\.enc$/.test(objectKey)) {
    throw new Error('Stored report object key is invalid.');
  }
  const directory = path.resolve(env.REPORT_STORAGE_DIR);
  const envelope = await readFile(path.join(directory, objectKey));
  if (envelope.length < 32 || envelope.subarray(0, 4).toString() !== 'ADR1') {
    throw new Error('Stored report is corrupt or uses an unsupported format.');
  }
  const iv = envelope.subarray(4, 16);
  const tag = envelope.subarray(16, 32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(envelope.subarray(32)), decipher.final()]);
}

export async function removeEncryptedReport(objectKey) {
  if (!/^[a-f\d]{48}\.enc$/.test(objectKey)) {
    throw new Error('Stored report object key is invalid.');
  }
  await unlink(path.join(path.resolve(env.REPORT_STORAGE_DIR), objectKey));
}
