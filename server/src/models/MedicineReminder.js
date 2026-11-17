import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const medicineReminderSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  medicineName: { type: String, required: true, trim: true, maxlength: 160 },
  instructions: { type: String, trim: true, maxlength: 1000 },
  scheduleTimes: [{ type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ }],
  repeat: { type: String, enum: ['daily', 'weekly', 'custom'], default: 'daily' },
  repeatDays: [{ type: Number, min: 0, max: 6 }],
  timezone: { type: String, default: 'Asia/Kolkata', maxlength: 80 },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date },
  isActive: { type: Boolean, default: true },
  isSynthetic: { type: Boolean, default: false },
});

medicineReminderSchema.index({ patientRef: 1, isActive: 1, startsAt: 1 });

export const MedicineReminder = registerModel('MedicineReminder', medicineReminderSchema);
