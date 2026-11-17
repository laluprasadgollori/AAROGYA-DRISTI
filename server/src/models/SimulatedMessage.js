import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const simulatedMessageSchema = createSchema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  channel: { type: String, enum: ['sms', 'whatsapp'], required: true },
  templateId: {
    type: String,
    enum: [
      'appointment_confirmation',
      'appointment_reminder',
      'appointment_reschedule',
      'missed_visit',
    ],
    required: true,
  },
  language: { type: String, enum: ['en', 'te'], required: true },
  message: { type: String, required: true, maxlength: 500 },
  simulatedAt: { type: Date, default: Date.now },
  isSynthetic: { type: Boolean, default: false },
});

export const SimulatedMessage = registerModel('SimulatedMessage', simulatedMessageSchema);
