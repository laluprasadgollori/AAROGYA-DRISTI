import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const qrTokenSchema = createSchema({
  tokenHash: { type: String, required: true, unique: true, select: false },
  purpose: { type: String, enum: ['registration', 'patient_portal'], required: true, index: true },
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  usedAt: { type: Date },
  revokedAt: { type: Date },
});

qrTokenSchema.index({ purpose: 1, patientRef: 1, expiresAt: 1 });

export const QrToken = registerModel('QrToken', qrTokenSchema);
