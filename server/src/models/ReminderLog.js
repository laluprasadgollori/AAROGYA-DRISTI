import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const reminderLogSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  reminderRef: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicineReminder', required: true },
  scheduledFor: { type: Date, required: true },
  status: { type: String, required: true, enum: ['taken', 'skipped'], default: 'taken' },
  recordedAt: { type: Date, required: true, default: Date.now },
});

reminderLogSchema.index({ patientRef: 1, recordedAt: -1 });

export const ReminderLog = registerModel('ReminderLog', reminderLogSchema);
