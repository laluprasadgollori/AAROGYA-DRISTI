import './modelTestEnv.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Screening } from '../src/models/index.js';
import {
  clinicalScreeningReviewSchema,
  createScreeningSchema,
} from '../src/validators/screeningValidators.js';
import {
  investigationCreateSchema,
  registerScreeningPatientSchema,
} from '../src/validators/oralScreeningValidators.js';

const patientRef = new mongoose.Types.ObjectId().toString();

test('screening intake requires explicit consent and rejects unrecognized fields', () => {
  const intake = {
    patientRef,
    consentAccepted: true,
    consentMethod: 'verbal',
    findings: { whitePatch: { present: true, durationDays: 90 } },
    exposureHistory: { chewingTobacco: { status: 'current', durationYears: 12 } },
  };
  assert.equal(createScreeningSchema.safeParse(intake).success, true);
  assert.equal(
    createScreeningSchema.safeParse({ ...intake, consentAccepted: false }).success,
    false,
  );
  assert.equal(createScreeningSchema.safeParse({ ...intake, aiState: 'confirmed' }).success, false);
  assert.equal(
    createScreeningSchema.safeParse({
      ...intake,
      findings: { unknownFinding: { present: true } },
    }).success,
    false,
  );
});

test('screening drafts may be saved offline but completed screenings require consent', async () => {
  const draft = new Screening({
    patientRef: new mongoose.Types.ObjectId(),
    screenedBy: new mongoose.Types.ObjectId(),
    status: 'scheduled',
    isSynthetic: true,
  });
  await draft.validate();

  const completed = new Screening({
    patientRef: new mongoose.Types.ObjectId(),
    screenedBy: new mongoose.Types.ObjectId(),
    status: 'completed',
    isSynthetic: true,
  });
  await assert.rejects(
    completed.validate(),
    /Completed screenings require recorded screening consent/,
  );

  completed.consentRef = new mongoose.Types.ObjectId();
  await completed.validate();
});

test('clinical review input accepts only signed-review fields and supported decisions', () => {
  const review = {
    decision: 'defer',
    conclusion: 'Further clinician assessment is appropriate.',
    nextSteps: 'Arrange an in-person review.',
  };
  assert.equal(clinicalScreeningReviewSchema.safeParse(review).success, true);
  assert.equal(
    clinicalScreeningReviewSchema.safeParse({ ...review, decision: 'diagnose' }).success,
    false,
  );
  assert.equal(
    clinicalScreeningReviewSchema.safeParse({ ...review, classification: 'cancer' }).success,
    false,
  );
});

test('screening registration requires data-processing consent and accepts only Aadhaar last four', () => {
  const registration = {
    name: 'Synthetic Patient',
    age: 46,
    sex: 'female',
    phone: '9876543210',
    village: 'G. Madugula',
    aadhaarLast4: '1234',
    duplicateChoice: 'confirm_new',
    consents: {
      oralExamination: true,
      imaging: true,
      teleconsultation: false,
      dataProcessing: true,
    },
    consentMethod: 'verbal',
  };
  assert.equal(registerScreeningPatientSchema.safeParse(registration).success, true);
  assert.equal(
    registerScreeningPatientSchema.safeParse({
      ...registration,
      consents: { ...registration.consents, dataProcessing: false },
    }).success,
    false,
  );
  assert.equal(
    registerScreeningPatientSchema.safeParse({ ...registration, aadhaarLast4: '123456789012' })
      .success,
    false,
  );
});

test('diagnostic orders accept only supported types and pathology requires histopathology', () => {
  const order = {
    screeningRef: new mongoose.Types.ObjectId().toString(),
    type: 'histopathology',
    details: 'Synthetic pathology follow-up',
    classification: 'pathology_confirmed',
    state: 'report_received',
  };
  assert.equal(investigationCreateSchema.safeParse(order).success, true);
  assert.equal(investigationCreateSchema.safeParse({ ...order, type: 'biopsy' }).success, false);
  assert.equal(
    investigationCreateSchema.safeParse({ ...order, state: 'diagnosed' }).success,
    false,
  );
});
