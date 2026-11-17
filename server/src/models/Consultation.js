import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const consultationSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  appointmentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  startedAt: { type: Date, required: true },
  endedAt: { type: Date },
  mode: { type: String, enum: ['in_person', 'phone', 'video'], required: true },
  status: { type: String, enum: ['scheduled', 'in_progress', 'completed', 'cancelled'] },
  clinicianNotes: { type: String, trim: true, maxlength: 5000 },
  followUpAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

consultationSchema.index({ doctorRef: 1, status: 1, startedAt: -1 });
consultationSchema.index({ patientRef: 1, startedAt: -1 });
consultationSchema.index(
  { appointmentRef: 1 },
  {
    unique: true,
    partialFilterExpression: { mode: 'video', appointmentRef: { $exists: true } },
    name: 'one_video_consultation_per_appointment',
  },
);

export const Consultation = registerModel('Consultation', consultationSchema);
