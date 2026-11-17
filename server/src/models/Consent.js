import mongoose from 'mongoose';
import { addAppendOnlyGuards, createSchema, registerModel } from './modelUtils.js';

const consentSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  consentType: {
    type: String,
    required: true,
    enum: [
      'care',
      'examination',
      'screening',
      'oral_examination',
      'imaging',
      'teleconsultation',
      'data_processing',
      'media_capture',
      'data_sharing',
      'research',
      'ai_conversation',
    ],
  },
  status: { type: String, required: true, enum: ['granted', 'revoked', 'declined'] },
  method: { type: String, required: true, enum: ['written', 'verbal', 'digital'] },
  grantedAt: { type: Date },
  revokedAt: { type: Date },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  language: { type: String, enum: ['en', 'te'], default: 'en' },
  version: { type: Number, min: 1, default: 1 },
  textVersion: { type: String, required: true, default: '1' },
  supersedesRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Consent' },
  isSynthetic: { type: Boolean, default: false },
});

consentSchema.index({ patientRef: 1, consentType: 1, status: 1, createdAt: -1 });
addAppendOnlyGuards(consentSchema);

export const Consent = registerModel('Consent', consentSchema);
