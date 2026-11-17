import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const symptomSchema = new mongoose.Schema(
  {
    present: { type: Boolean, default: false },
    durationDays: { type: Number, min: 0, max: 36500 },
    site: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false },
);
const exposureSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['never', 'current', 'former', 'unknown'] },
    durationYears: { type: Number, min: 0, max: 120 },
    frequency: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false },
);

const screeningSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  screeningType: { type: String, enum: ['oral_cavity'], default: 'oral_cavity' },
  screenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  consentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Consent' },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  findings: {
    ulcer: { type: symptomSchema, default: () => ({}) },
    whitePatch: { type: symptomSchema, default: () => ({}) },
    redPatch: { type: symptomSchema, default: () => ({}) },
    pain: { type: symptomSchema, default: () => ({}) },
    swallowingDifficulty: { type: symptomSchema, default: () => ({}) },
    restrictedMouthOpening: { type: symptomSchema, default: () => ({}) },
    bleeding: { type: symptomSchema, default: () => ({}) },
    visibleGrowth: { type: symptomSchema, default: () => ({}) },
  },
  exposureHistory: {
    smoking: { type: exposureSchema, default: () => ({}) },
    chewingTobacco: { type: exposureSchema, default: () => ({}) },
    gutkha: { type: exposureSchema, default: () => ({}) },
    arecaNut: { type: exposureSchema, default: () => ({}) },
    reverseSmoking: { type: exposureSchema, default: () => ({}) },
    other: {
      type: new mongoose.Schema(
        {
          ...exposureSchema.obj,
          details: { type: String, trim: true, maxlength: 240 },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
  },
  status: {
    type: String,
    enum: ['scheduled', 'in_progress', 'completed', 'referred'],
    default: 'scheduled',
  },
  screenedAt: { type: Date },
  symptomsRecorded: { type: Boolean, default: false },
  followUpDueAt: { type: Date },
  notes: { type: String, trim: true, maxlength: 1500 },
  recaptureRequested: { type: Boolean, default: false },
  moreInfoRequested: { type: Boolean, default: false },
  isSynthetic: { type: Boolean, default: false },
});

screeningSchema.pre('validate', function requireConsentForCompletedScreening() {
  if (['completed', 'referred'].includes(this.status) && !this.consentRef) {
    this.invalidate('consentRef', 'Completed screenings require recorded screening consent.');
  }
});
screeningSchema.index({ status: 1, followUpDueAt: 1, createdAt: -1 });
screeningSchema.index({ patientRef: 1, createdAt: -1 });
screeningSchema.index({ screenedBy: 1, createdAt: -1 });

export const Screening = registerModel('Screening', screeningSchema);
