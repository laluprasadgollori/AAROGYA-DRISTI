import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const appointmentScheduleLockSchema = createSchema({
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  version: { type: Number, default: 0 },
});

appointmentScheduleLockSchema.index({ doctorRef: 1, date: 1 }, { unique: true });

export const AppointmentScheduleLock = registerModel(
  'AppointmentScheduleLock',
  appointmentScheduleLockSchema,
);
