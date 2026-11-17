import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';
import { investigationClassifications, investigationStates } from './modelEnums.js';

const investigationVersionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, required: true },
    state: { type: String, enum: investigationStates, required: true },
    classification: { type: String, enum: investigationClassifications, required: true },
    nextAction: { type: String, trim: true, maxlength: 1500 },
  },
  { _id: false },
);

const investigationSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  screeningRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Screening' },
  referralRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Referral' },
  advisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  classifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  classificationSignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  classificationSignedAt: { type: Date },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  type: {
    type: String,
    required: true,
    enum: [
      'clinical_reexamination',
      'biopsy',
      'histopathology',
      'ct',
      'mri',
      'other',
      'imaging',
      'laboratory',
    ],
  },
  details: { type: String, trim: true, maxlength: 1500 },
  reportObjectKey: { type: String, trim: true, maxlength: 512, select: false },
  reportContentType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'] },
  reportFileName: { type: String, trim: true, maxlength: 160 },
  reportUploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  state: { type: String, required: true, enum: investigationStates, default: 'advised' },
  classification: { type: String, required: true, enum: investigationClassifications },
  classificationSource: {
    type: String,
    required: true,
    enum: ['screening', 'clinician', 'pathology'],
  },
  advisedAt: { type: Date, default: Date.now },
  reportReceivedAt: { type: Date },
  clinicianReviewedAt: { type: Date },
  nextAction: { type: String, trim: true, maxlength: 1500 },
  version: { type: Number, min: 1, default: 1 },
  changeHistory: { type: [investigationVersionSchema], default: [] },
  isSynthetic: { type: Boolean, default: false },
});

investigationSchema.pre('validate', function validateClassificationSource() {
  if (this.classification === 'pathology_confirmed' && this.classificationSource !== 'pathology') {
    this.invalidate(
      'classificationSource',
      'Pathology-confirmed classification requires a pathology source.',
    );
  }
  if (this.reportObjectKey && !this.reportContentType) {
    this.invalidate('reportContentType', 'An attached report requires its verified content type.');
  }
});
investigationSchema.index({ state: 1, updatedAt: -1 });
investigationSchema.index({ hospitalRef: 1, state: 1, advisedAt: -1 });
investigationSchema.index({ patientRef: 1, advisedAt: -1 });

export const Investigation = registerModel('Investigation', investigationSchema);
