import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const mediaAssetSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  screeningRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Screening' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  storageProvider: { type: String, enum: ['local', 'azure_blob', 's3'], default: 'local' },
  objectKey: { type: String, required: true, trim: true, maxlength: 512, select: false },
  contentType: { type: String, required: true, enum: ['image/jpeg', 'image/png', 'image/webp'] },
  bodySite: {
    type: String,
    enum: ['tongue', 'left_cheek', 'right_cheek', 'palate', 'gums', 'floor_of_mouth'],
  },
  sizeBytes: { type: Number, required: true, min: 1, max: 20 * 1024 * 1024 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  captureConsentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Consent', required: true },
  isSynthetic: { type: Boolean, default: false },
});

mediaAssetSchema.index({ screeningRef: 1, createdAt: -1 });
mediaAssetSchema.index({ sha256: 1 });

export const MediaAsset = registerModel('MediaAsset', mediaAssetSchema);
