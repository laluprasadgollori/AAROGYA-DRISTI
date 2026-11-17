import { createSchema, registerModel } from './modelUtils.js';

export const demoStepKeys = [
  'register_telugu',
  'capture_quality',
  'ai_limitations',
  'medical_officer_review',
  'video_consultation',
  'hospital_appointment',
  'biopsy_report',
  'clinical_result',
  'navigator_dashboard',
  'role_audit',
];

export const demoSimulationKeys = [
  'poor_image',
  'network_failure',
  'missed_appointment',
  'unauthorized_access',
  'doctor_override',
  'language_switch',
  'offline_registration',
];

const demoConfigurationSchema = createSchema({
  key: { type: String, unique: true, default: 'global' },
  enabled: { type: Boolean, default: false },
  steps: {
    type: [
      {
        key: { type: String, enum: demoStepKeys, required: true },
        completedAt: { type: Date },
        completedBy: { type: String, trim: true, maxlength: 120 },
      },
    ],
    default: () => demoStepKeys.map((key) => ({ key })),
    validate: (steps) =>
      steps.length === demoStepKeys.length &&
      new Set(steps.map(({ key }) => key)).size === demoStepKeys.length,
  },
  simulations: {
    type: [
      {
        key: { type: String, enum: demoSimulationKeys, required: true },
        lastRunAt: { type: Date, required: true },
        runCount: { type: Number, min: 1, default: 1 },
        lastRunBy: { type: String, trim: true, maxlength: 120, required: true },
      },
    ],
    default: [],
    validate: (items) => items.length <= demoSimulationKeys.length,
  },
  updatedBy: { type: String, trim: true, maxlength: 120 },
});

export const DemoConfiguration = registerModel('DemoConfiguration', demoConfigurationSchema);
