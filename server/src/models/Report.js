import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const reportSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  originalName: { type: String, required: true, trim: true, maxlength: 180 },
  mimeType: { type: String, required: true, enum: ['application/pdf', 'image/jpeg', 'image/png'] },
  sizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
  encryptedObjectKey: { type: String, required: true, select: false, immutable: true },
  sha256: { type: String, required: true, select: false, immutable: true },
  isSynthetic: { type: Boolean, default: false },
});

reportSchema.index({ patientRef: 1, createdAt: -1 });

export const Report = registerModel('Report', reportSchema);
