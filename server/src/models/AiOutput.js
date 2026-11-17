import mongoose from 'mongoose';
import { addAppendOnlyGuards, createSchema, registerModel } from './modelUtils.js';
import { aiOutputStates } from './modelEnums.js';

const overlaySchema = new mongoose.Schema(
  {
    objectKey: { type: String, required: true, trim: true, maxlength: 512, select: false },
    contentType: { type: String, required: true, enum: ['image/png', 'image/webp'] },
  },
  { _id: false },
);

const aiOutputSchema = createSchema({
  screeningRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Screening',
    required: true,
    index: true,
  },
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  mediaAssetRef: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaAsset', required: true },
  modelName: { type: String, required: true, trim: true, maxlength: 120 },
  modelVersion: { type: String, required: true, trim: true, maxlength: 80 },
  notForClinicalUse: { type: Boolean, required: true, enum: [true], default: true },
  state: { type: String, required: true, enum: aiOutputStates },
  confidence: { type: Number, min: 0, max: 1 },
  limitations: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000,
    default: 'Illustrative advisory only; not trained or validated for clinical use.',
  },
  localisationProvided: { type: Boolean, required: true, default: false },
  overlay: { type: overlaySchema },
  generatedAt: { type: Date, required: true, default: Date.now, immutable: true },
  isSynthetic: { type: Boolean, default: false },
});

aiOutputSchema.pre('validate', function validateOverlay() {
  if (this.overlay && !this.localisationProvided) {
    this.invalidate('overlay', 'An overlay requires explicit model localisation output.');
  }
});
aiOutputSchema.index({ screeningRef: 1, generatedAt: -1 });
aiOutputSchema.index({ patientRef: 1, generatedAt: -1 });
addAppendOnlyGuards(aiOutputSchema);

export const AiOutput = registerModel('AiOutput', aiOutputSchema);
