import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';
import { Counter } from './Counter.js';

const exposureSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['never', 'current', 'former', 'unknown'],
      default: 'unknown',
    },
    durationYears: { type: Number, min: 0, max: 120, default: 0 },
    frequency: { type: String, trim: true, maxlength: 120, default: '' },
  },
  { _id: false },
);

const exposureHistorySchema = new mongoose.Schema(
  {
    smoking: { type: exposureSchema, default: () => ({}) },
    chewingTobacco: { type: exposureSchema, default: () => ({}) },
    gutkha: { type: exposureSchema, default: () => ({}) },
    arecaNut: { type: exposureSchema, default: () => ({}) },
    reverseSmoking: { type: exposureSchema, default: () => ({}) },
    other: {
      ...exposureSchema.obj,
      details: { type: String, trim: true, maxlength: 240 },
    },
  },
  { _id: false },
);

const symptomSchema = new mongoose.Schema(
  {
    present: { type: Boolean, default: false },
    durationDays: { type: Number, min: 0, max: 36500 },
    site: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false },
);

const symptomsSchema = new mongoose.Schema(
  {
    ulcer: { type: symptomSchema, default: () => ({}) },
    whitePatch: { type: symptomSchema, default: () => ({}) },
    redPatch: { type: symptomSchema, default: () => ({}) },
    pain: { type: symptomSchema, default: () => ({}) },
    swallowingDifficulty: { type: symptomSchema, default: () => ({}) },
    restrictedMouthOpening: { type: symptomSchema, default: () => ({}) },
    bleeding: { type: symptomSchema, default: () => ({}) },
    visibleGrowth: { type: symptomSchema, default: () => ({}) },
  },
  { _id: false },
);

const patientSchema = createSchema({
  patientCode: {
    type: String,
    required: true,
    trim: true,
    match: /^AD-\d{4}-\d{6}$/,
    immutable: true,
  },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  district: { type: String, trim: true, maxlength: 120 },
  state: { type: String, trim: true, maxlength: 120 },
  pinCode: { type: String, trim: true, match: /^\d{6}$/ },
  dob: { type: Date },
  age: { type: Number, min: 0, max: 125 },
  sex: {
    type: String,
    required: true,
    enum: ['female', 'male', 'other', 'unknown'],
  },
  phone: { type: String, required: true, trim: true, match: /^[+\d][\d\s()-]{7,19}$/ },
  village: { type: String, required: true, trim: true, maxlength: 120 },
  habitation: { type: String, trim: true, maxlength: 120 },
  gramPanchayat: { type: String, trim: true, maxlength: 120 },
  mandal: { type: String, trim: true, maxlength: 120 },
  phc: { type: String, trim: true, maxlength: 160 },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', index: true },
  careAssignmentRevision: { type: Number, min: 0, default: 0, select: false },
  preferredLanguage: { type: String, enum: ['en', 'te'], default: 'en' },
  allergies: { type: String, maxlength: 6000 },
  medicalHistory: { type: String, maxlength: 12000 },
  profilePhotoObjectKey: { type: String, maxlength: 512, select: false },
  profilePhotoMimeType: { type: String, enum: ['image/jpeg', 'image/png'] },
  profilePhotoSha256: { type: String, match: /^[a-f\d]{64}$/i, select: false },
  emergencyContact: {
    name: { type: String, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 20 },
    relationship: { type: String, trim: true, maxlength: 80 },
  },
  aadhaarLast4: { type: String, match: /^\d{4}$/, select: false },
  priorScreeningHistory: { type: String, trim: true, maxlength: 1500 },
  priorReferralHistory: { type: String, trim: true, maxlength: 1500 },
  duplicateDetectionHash: { type: String, required: true, select: false },
  exposureHistory: { type: exposureHistorySchema, default: () => ({}) },
  symptoms: { type: symptomsSchema, default: () => ({}) },
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  erasedAt: { type: Date },
  isErased: { type: Boolean, default: false, index: true },
  isSynthetic: { type: Boolean, default: false, index: true },
});

function normalizeIdentityPart(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('en')
    .replace(/\s+/g, ' ');
}

export function createPatientDuplicateHash({ name, dob, age, village, phone }) {
  const dedupeSecret = process.env.PATIENT_DEDUPE_SECRET;
  if (!dedupeSecret || dedupeSecret.length < 32) {
    throw new Error('PATIENT_DEDUPE_SECRET must be configured before patient identity hashing.');
  }

  const birthKey = dob ? new Date(dob).toISOString().slice(0, 10) : `age:${Number(age)}`;
  const identity = [
    normalizeIdentityPart(name),
    birthKey,
    normalizeIdentityPart(village),
    String(phone ?? '').replace(/\D/g, ''),
  ].join('|');

  return createHmac('sha256', dedupeSecret).update(identity, 'utf8').digest('hex');
}

patientSchema.pre('validate', async function preparePatient() {
  if (!this.dob && (this.age === null || this.age === undefined)) {
    this.invalidate('dob', 'Provide either a date of birth or age.');
  }
  if (this.dob && this.dob > new Date()) {
    this.invalidate('dob', 'Date of birth cannot be in the future.');
  }

  if (this.isNew && !this.patientCode) {
    const year = new Date().getFullYear();
    const counter = await Counter.findOneAndUpdate(
      { _id: `patient-code:${year}` },
      { $inc: { sequence: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    this.patientCode = `AD-${year}-${String(counter.sequence).padStart(6, '0')}`;
  }

  if (!this.duplicateDetectionHash && this.name && this.village && this.phone) {
    this.duplicateDetectionHash = createPatientDuplicateHash(this);
  }
});

patientSchema.index({ patientCode: 1 }, { unique: true });
patientSchema.index({ duplicateDetectionHash: 1 });
patientSchema.index({ village: 1, gramPanchayat: 1, mandal: 1 });
patientSchema.index({ name: 'text', village: 'text', gramPanchayat: 'text' });

export const Patient = registerModel('Patient', patientSchema);
