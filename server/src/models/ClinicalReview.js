import mongoose from 'mongoose';
import { addAppendOnlyGuards, createSchema, registerModel } from './modelUtils.js';
import { clinicalReviewDecisions } from './modelEnums.js';

const clinicalReviewSchema = createSchema({
  screeningRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Screening', required: true },
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  aiOutputRef: { type: mongoose.Schema.Types.ObjectId, ref: 'AiOutput' },
  version: { type: Number, required: true, min: 1 },
  supersedes: { type: mongoose.Schema.Types.ObjectId, ref: 'ClinicalReview' },
  decision: { type: String, required: true, enum: clinicalReviewDecisions },
  conclusion: { type: String, required: true, trim: true, minlength: 2, maxlength: 3000 },
  findings: { type: mongoose.Schema.Types.Mixed },
  notes: { type: String, trim: true, maxlength: 3000 },
  requestRecapture: { type: Boolean, default: false },
  requestMoreInfo: { type: Boolean, default: false },
  nextSteps: { type: String, trim: true, maxlength: 2000 },
  signedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  signedAt: { type: Date, required: true, default: Date.now, immutable: true },
  isSynthetic: { type: Boolean, default: false },
});

clinicalReviewSchema.pre('validate', function ensureConclusion(next) {
  if (!this.conclusion) {
    this.conclusion =
      this.notes ||
      (typeof this.findings === 'string' && this.findings.trim()
        ? this.findings.trim()
        : 'Clinical review findings recorded.');
  }
  next();
});

clinicalReviewSchema.index({ screeningRef: 1, version: 1 }, { unique: true });
clinicalReviewSchema.index({ patientRef: 1, signedAt: -1 });
addAppendOnlyGuards(clinicalReviewSchema);

export const ClinicalReview = registerModel('ClinicalReview', clinicalReviewSchema);
