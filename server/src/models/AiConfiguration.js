import { createSchema, registerModel } from './modelUtils.js';
import { aiLanguages } from '../config/aiLanguages.js';

const aiConfigurationSchema = createSchema({
  key: { type: String, required: true, unique: true, default: 'global' },
  provider: {
    type: String,
    required: true,
    enum: ['openai_compatible', 'disabled'],
    default: 'openai_compatible',
  },
  modelName: { type: String, trim: true, maxlength: 120, default: '' },
  enabledLanguages: {
    type: [String],
    required: true,
    default: Object.keys(aiLanguages),
  },
  safetyText: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000,
    default:
      'AI is an assistant, not a human doctor. It cannot diagnose, prescribe, or replace a clinician.',
  },
  disclaimerText: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000,
    default: 'Informational only. Not a medical diagnosis or a substitute for clinical care.',
  },
  safetyVersion: { type: Number, min: 1, default: 1 },
  safetyHistory: {
    type: [
      {
        version: { type: Number, min: 1, required: true },
        safetyText: { type: String, required: true, maxlength: 1000 },
        disclaimerText: { type: String, required: true, maxlength: 1000 },
        changedBy: { type: String, required: true },
        changedAt: { type: Date, required: true },
      },
    ],
    default: [],
    validate: (history) => history.length <= 50,
  },
  emergencyNumber: { type: String, trim: true, maxlength: 20, default: '112' },
  urgentReferralSlaHours: { type: Number, min: 1, max: 168, default: 24 },
  featureFlags: {
    patient: { type: Boolean, default: true },
    screening: { type: Boolean, default: true },
    aiDoctor: { type: Boolean, default: true },
    teleconsultation: { type: Boolean, default: true },
    offlineSync: { type: Boolean, default: true },
  },
  avatarProviderEnabled: { type: Boolean, default: false },
  updatedBy: { type: String },
});

export const AiConfiguration = registerModel('AiConfiguration', aiConfigurationSchema);
