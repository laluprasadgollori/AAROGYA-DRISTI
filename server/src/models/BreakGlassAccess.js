import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const breakGlassAccessSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  reasonCiphertext: { type: String, required: true, select: false },
  grantedAt: { type: Date, required: true, default: Date.now, immutable: true },
  expiresAt: { type: Date, required: true, index: true, immutable: true },
  revokedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

breakGlassAccessSchema.index({ userRef: 1, patientRef: 1, expiresAt: 1, revokedAt: 1 });

export const BreakGlassAccess = registerModel('BreakGlassAccess', breakGlassAccessSchema);
