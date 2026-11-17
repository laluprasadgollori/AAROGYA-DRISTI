import './modelTestEnv.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as models from '../src/models/index.js';
import { roles } from '../src/models/modelEnums.js';
import {
  aiOutputInputSchema,
  investigationInputSchema,
  patientInputSchema,
  userInputSchema,
} from '../src/validators/domainValidators.js';

test('all requested Mongoose models are registered with timestamps', () => {
  const expectedModels = [
    'AiChatSession',
    'AiOutput',
    'Appointment',
    'AppointmentScheduleLock',
    'AuthSession',
    'AuditLog',
    'CareAssignment',
    'ClinicalReview',
    'Consent',
    'Consultation',
    'DoctorProfile',
    'HealthContent',
    'Hospital',
    'Investigation',
    'LearningProgress',
    'MediaAsset',
    'MedicineReminder',
    'NavigationTask',
    'Notification',
    'Patient',
    'Referral',
    'Screening',
    'SyncOperation',
    'User',
  ];

  for (const modelName of expectedModels) {
    assert.ok(models[modelName], `${modelName} should be exported`);
    assert.equal(models[modelName].schema.options.timestamps, true, `${modelName} timestamps`);
  }
  assert.equal(roles.length, 7);
});

test('patient identity hash is stable across case, whitespace, and phone formatting', () => {
  const firstHash = models.createPatientDuplicateHash({
    name: ' Synthetic Person ',
    age: 46,
    village: 'G. Madugula',
    phone: '+91 00000-00001',
  });
  const secondHash = models.createPatientDuplicateHash({
    name: 'synthetic person',
    age: 46,
    village: 'g. madugula',
    phone: '+910000000001',
  });

  assert.equal(firstHash, secondHash);
  assert.match(firstHash, /^[a-f\d]{64}$/);
});

test('patient requires date of birth or age and validates the optional Aadhaar suffix', async () => {
  const patient = new models.Patient({
    patientCode: 'AD-2026-000001',
    name: 'Synthetic Person',
    age: 46,
    sex: 'female',
    phone: '+910000000001',
    village: 'G. Madugula',
    aadhaarLast4: '1234',
    isSynthetic: true,
  });

  await patient.validate();
  assert.match(patient.duplicateDetectionHash, /^[a-f\d]{64}$/);
  assert.equal(patient.aadhaarLast4, '1234');

  const missingAgeAndDob = new models.Patient({
    patientCode: 'AD-2026-000002',
    name: 'Synthetic Person Two',
    sex: 'male',
    phone: '+910000000002',
    village: 'Paderu',
  });
  await assert.rejects(missingAgeAndDob.validate(), /Provide either a date of birth or age/);
});

test('health education validates department topics and safe caption URLs', async () => {
  const content = new models.HealthContent({
    slug: 'common-symptoms',
    language: 'te',
    title: 'Synthetic health education',
    body: 'General health information.',
    category: 'symptoms',
    department: 'General Medicine',
    captions: [{ language: 'te', url: '/captions/common-symptoms-te.vtt' }],
    status: 'published',
  });
  await content.validate();

  const unsafeContent = new models.HealthContent({
    ...content.toObject(),
    captions: [{ language: 'te', url: 'javascript:alert(1)' }],
  });
  await assert.rejects(unsafeContent.validate(), /javascript:alert/);
});

test('doctor accounts require a doctorType in the Mongoose model', async () => {
  const doctor = new models.User({
    name: 'Synthetic Doctor',
    email: 'doctor@example.test',
    role: 'doctor',
    isSynthetic: true,
  });

  await assert.rejects(doctor.validate(), /Doctor accounts require a doctorType/);
});

test('Zod validators enforce role-specific doctor types and reject raw Aadhaar input', () => {
  assert.equal(
    userInputSchema.safeParse({
      name: 'Synthetic Doctor',
      email: 'doctor@example.test',
      role: 'doctor',
    }).success,
    false,
  );
  assert.equal(
    patientInputSchema.safeParse({
      name: 'Synthetic Person',
      age: 46,
      sex: 'female',
      phone: '+910000000001',
      village: 'G. Madugula',
      aadhaar: '123456789012',
    }).success,
    false,
  );
  assert.equal(
    patientInputSchema.safeParse({
      name: 'Synthetic Person',
      age: 46,
      sex: 'female',
      phone: '+910000000001',
      village: 'G. Madugula',
      aadhaarLast4: '1234',
    }).success,
    true,
  );
});

test('AI output requires the advisory-only marker and localisation for overlays', async () => {
  const refs = {
    screeningRef: new mongoose.Types.ObjectId().toString(),
    patientRef: new mongoose.Types.ObjectId().toString(),
    mediaAssetRef: new mongoose.Types.ObjectId().toString(),
    modelName: 'synthetic-model',
    modelVersion: 'demo-1',
  };

  assert.equal(
    aiOutputInputSchema.safeParse({
      ...refs,
      state: 'suspicious_for_review',
      notForClinicalUse: false,
    }).success,
    false,
  );
  assert.equal(
    aiOutputInputSchema.safeParse({
      ...refs,
      state: 'suspicious_for_review',
      notForClinicalUse: true,
      overlay: { objectKey: 'overlay.png', contentType: 'image/png' },
    }).success,
    false,
  );

  const validOutput = new models.AiOutput({
    ...refs,
    state: 'insufficient_image',
    notForClinicalUse: true,
  });
  await validOutput.validate();
});

test('investigation cannot label AI-originated flags as pathology-confirmed', async () => {
  const investigation = new models.Investigation({
    patientRef: new mongoose.Types.ObjectId(),
    advisedBy: new mongoose.Types.ObjectId(),
    classifiedBy: new mongoose.Types.ObjectId(),
    type: 'biopsy',
    state: 'advised',
    classification: 'pathology_confirmed',
    classificationSource: 'screening',
  });

  await assert.rejects(investigation.validate(), /Pathology-confirmed classification requires/);
  assert.equal(
    investigationInputSchema.safeParse({
      patientRef: new mongoose.Types.ObjectId().toString(),
      type: 'biopsy',
      classification: 'pathology_confirmed',
      classificationSource: 'screening',
    }).success,
    false,
  );
});

test('AiOutput and AuditLog reject document updates and query updates', async () => {
  const aiOutput = models.AiOutput.hydrate({
    _id: new mongoose.Types.ObjectId(),
    screeningRef: new mongoose.Types.ObjectId(),
    patientRef: new mongoose.Types.ObjectId(),
    mediaAssetRef: new mongoose.Types.ObjectId(),
    modelName: 'synthetic-model',
    modelVersion: 'demo-1',
    notForClinicalUse: true,
    state: 'insufficient_image',
    generatedAt: new Date(),
  });
  const auditLog = models.AuditLog.hydrate({
    _id: new mongoose.Types.ObjectId(),
    action: 'read',
    resourceType: 'Patient',
    occurredAt: new Date(),
  });
  const clinicalReview = models.ClinicalReview.hydrate({
    _id: new mongoose.Types.ObjectId(),
    screeningRef: new mongoose.Types.ObjectId(),
    patientRef: new mongoose.Types.ObjectId(),
    version: 1,
    decision: 'agree',
    conclusion: 'Review recorded.',
    signedBy: new mongoose.Types.ObjectId(),
    signedAt: new Date(),
  });

  await assert.rejects(aiOutput.save(), /append-only/);
  await assert.rejects(auditLog.save(), /append-only/);
  await assert.rejects(clinicalReview.save(), /append-only/);
  await assert.rejects(
    models.AiOutput.updateOne({}, { $set: { modelName: 'changed' } }).exec(),
    /append-only/,
  );
  await assert.rejects(
    models.ClinicalReview.updateOne({}, { $set: { conclusion: 'silently edited' } }).exec(),
    /append-only/,
  );
  await assert.rejects(models.ClinicalReview.deleteOne({}).exec(), /append-only/);
  await assert.rejects(models.AuditLog.deleteMany({}).exec(), /append-only/);
});

test('SyncOperation has a unique idempotency key and Patient has a unique patient code', () => {
  const syncIndexes = models.SyncOperation.schema.indexes();
  const patientIndexes = models.Patient.schema.indexes();

  assert.ok(syncIndexes.some(([keys, options]) => keys.clientOpId === 1 && options.unique));
  assert.ok(patientIndexes.some(([keys, options]) => keys.patientCode === 1 && options.unique));
});

test('appointment schedule locks serialize concurrent bookings by doctor and local date', () => {
  const indexes = models.AppointmentScheduleLock.schema.indexes();

  assert.ok(
    indexes.some(
      ([keys, options]) => keys.doctorRef === 1 && keys.date === 1 && options.unique === true,
    ),
  );
  assert.equal(models.DoctorProfile.schema.path('isVerified').defaultValue, false);
});
