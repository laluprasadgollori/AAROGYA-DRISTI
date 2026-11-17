import { createSchema, registerModel } from './modelUtils.js';

const retentionPolicySchema = createSchema({
  key: { type: String, enum: ['global'], unique: true, default: 'global' },
  periods: {
    authenticationSessionsDays: { type: Number, min: 1, max: 3650, default: 90 },
    notificationsDays: { type: Number, min: 1, max: 3650, default: 365 },
    simulatedMessagesDays: { type: Number, min: 1, max: 3650, default: 365 },
    clinicalRecordsDays: { type: Number, min: 1, max: 36500, default: 3650 },
    auditEvidenceDays: { type: Number, min: 365, max: 36500, default: 3650 },
  },
  updatedBy: { type: String, maxlength: 120 },
});

export const RetentionPolicy = registerModel('RetentionPolicy', retentionPolicySchema);
