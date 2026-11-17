import mongoose from 'mongoose';
import { addAppendOnlyGuards, createSchema, registerModel } from './modelUtils.js';

const doctorAccessConsentSchema = createSchema({
  requestId: { type: mongoose.Schema.Types.ObjectId, required: true },
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  scope: {
    type: String,
    required: true,
    enum: ['clinical_case', 'consultations', 'prescriptions'],
  },
  purposeCiphertext: { type: String, required: true, select: false, maxlength: 1200 },
  status: { type: String, required: true, enum: ['pending', 'approved', 'rejected', 'revoked'] },
  version: { type: Number, required: true, min: 1 },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requestedAt: { type: Date, required: true },
  decidedAt: { type: Date },
  revokedAt: { type: Date },
  language: { type: String, enum: ['en', 'te'], default: 'en' },
  supersedesRef: { type: mongoose.Schema.Types.ObjectId, ref: 'DoctorAccessConsent' },
  isSynthetic: { type: Boolean, default: false },
});

doctorAccessConsentSchema.index({ requestId: 1, version: 1 }, { unique: true });
doctorAccessConsentSchema.index({ patientRef: 1, doctorRef: 1, scope: 1, createdAt: -1 });
addAppendOnlyGuards(doctorAccessConsentSchema);

export const DoctorAccessConsent = registerModel('DoctorAccessConsent', doctorAccessConsentSchema);
