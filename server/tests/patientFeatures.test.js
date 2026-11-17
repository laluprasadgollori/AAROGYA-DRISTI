import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  createReminderSchema,
  contentQuerySchema,
  educationProgressSchema,
  explainTermsSchema,
  patientProfileSchema,
  qrGenerateSchema,
  qrLookupSchema,
  qrRegisterSchema,
} from '../src/validators/patientValidators.js';
import { createPrescriptionSchema } from '../src/validators/doctorValidators.js';
import { registerInputSchema } from '../src/validators/authValidators.js';

test('patient profile updates reject protected or unknown fields and permit clearing optional contact details', () => {
  const invalid = patientProfileSchema.safeParse({ patientCode: 'AD-2026-000001' });
  assert.equal(invalid.success, false);

  const contact = patientProfileSchema.safeParse({
    emergencyContact: { phone: '', name: '' },
  });
  assert.equal(contact.success, true);
  if (contact.success) assert.equal(contact.data.emergencyContact.phone, undefined);
  assert.equal(
    patientProfileSchema.safeParse({ district: 'Demo District', pinCode: '530001' }).success,
    true,
  );
  assert.equal(patientProfileSchema.safeParse({ pinCode: '123' }).success, false);
});

test('QR input validation accepts only supported use and opaque tokens', () => {
  const token = 'A'.repeat(43);
  assert.equal(qrGenerateSchema.safeParse({ purpose: 'patient_portal' }).success, true);
  assert.equal(qrGenerateSchema.safeParse({ purpose: 'anything' }).success, false);
  assert.equal(qrLookupSchema.safeParse({ token }).success, true);
  assert.equal(qrLookupSchema.safeParse({ token: 'patient-id' }).success, false);
  assert.equal(qrRegisterSchema.safeParse({ token, name: 'Synthetic Person' }).success, false);
});

test('registration validates extended patient profile fields and never accepts Aadhaar lookup data', () => {
  const result = registerInputSchema.safeParse({
    name: 'Synthetic Person',
    email: 'person@example.test',
    phone: '+919876543210',
    password: 'DemoSecure#12345',
    sex: 'unknown',
    age: 38,
    village: 'Demo Village',
    district: 'Demo District',
    state: 'Andhra Pradesh',
    pinCode: '530001',
    allergies: 'Synthetic allergy note',
    medicalHistory: 'Synthetic history note',
    emergencyContact: { name: 'Synthetic Contact', phone: '+919876543211' },
  });
  assert.equal(result.success, true);
  assert.equal(
    registerInputSchema.safeParse({
      name: 'Synthetic Person',
      email: 'person@example.test',
      phone: '+919876543210',
      password: 'DemoSecure#12345',
      sex: 'unknown',
      age: 38,
      village: 'Demo Village',
      aadhaarNumber: '000000000000',
    }).success,
    false,
  );
});

test('non-daily reminder schedules require at least one weekday', () => {
  const common = {
    medicineName: 'Patient-entered medicine',
    scheduleTimes: ['09:00'],
    repeat: 'weekly',
    repeatDays: [],
    startsAt: new Date().toISOString(),
  };
  assert.equal(createReminderSchema.safeParse(common).success, false);
  assert.equal(createReminderSchema.safeParse({ ...common, repeatDays: [1, 3] }).success, true);
});

test('report explanation validates a bounded list of terms and language', () => {
  assert.equal(explainTermsSchema.safeParse({ terms: ['biopsy'], language: 'te' }).success, true);
  assert.equal(
    explainTermsSchema.safeParse({ terms: Array(11).fill('term'), language: 'en' }).success,
    false,
  );
});

test('prescription and education inputs enforce patient, medicine, department, and progress bounds', () => {
  const patientId = '507f1f77bcf86cd799439011';
  assert.equal(
    createPrescriptionSchema.safeParse({
      patientId,
      items: [{ name: 'Clinician-prescribed medicine', instructions: 'As directed' }],
    }).success,
    true,
  );
  assert.equal(
    createPrescriptionSchema.safeParse({
      patientId,
      items: [{ name: 'Medicine', instructions: 'As directed', extra: 'not allowed' }],
    }).success,
    false,
  );
  assert.equal(
    contentQuerySchema.safeParse({ language: 'te', department: 'Cardiology' }).success,
    true,
  );
  assert.equal(contentQuerySchema.safeParse({ topic: 'symptoms' }).success, true);
  assert.equal(
    educationProgressSchema.safeParse({ contentId: patientId, progressPercent: 100 }).success,
    true,
  );
  assert.equal(
    educationProgressSchema.safeParse({ contentId: patientId, progressPercent: 101 }).success,
    false,
  );
});

test('report storage encrypts file bytes and verifies the authenticated payload', async () => {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '4000';
  process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/aarogya_report_storage_test';
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
  process.env.PATIENT_DEDUPE_SECRET = 'test-patient-dedupe-secret-with-more-than-32-characters';
  process.env.MFA_ENCRYPTION_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.REPORT_ENCRYPTION_KEY =
    'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
  process.env.CLIENT_URL = 'http://localhost:5173';
  const directory = await mkdtemp(path.join(tmpdir(), 'aarogya-report-test-'));
  process.env.REPORT_STORAGE_DIR = directory;
  const { encryptAndStoreReport, readEncryptedReport } =
    await import('../src/services/reportStorageService.js');
  const plaintext = Buffer.from('%PDF-1.7 synthetic report bytes');

  try {
    const objectKey = await encryptAndStoreReport(plaintext);
    const stored = await readFile(path.join(directory, objectKey));
    assert.equal(stored.includes(plaintext), false);
    assert.deepEqual(await readEncryptedReport(objectKey), plaintext);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
