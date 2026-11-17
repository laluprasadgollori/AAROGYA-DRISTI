import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const appointmentSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  department: { type: String, trim: true, maxlength: 100 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startsAt: { type: Date, required: true, index: true },
  endsAt: { type: Date },
  type: { type: String, enum: ['screening', 'consultation', 'follow_up'], required: true },
  mode: { type: String, enum: ['in_person', 'video'], default: 'in_person', required: true },
  status: {
    type: String,
    enum: ['requested', 'scheduled', 'completed', 'cancelled', 'no_show', 'attended', 'missed'],
    default: 'requested',
  },
  notes: { type: String, trim: true, maxlength: 1000 },
  missedReason: { type: String, trim: true, maxlength: 500 },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  attendanceMarkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  attendanceMarkedAt: { type: Date },
  aiChatSessionRef: { type: mongoose.Schema.Types.ObjectId, ref: 'AiChatSession' },
  isSynthetic: { type: Boolean, default: false },
});

appointmentSchema.index({ doctorRef: 1, status: 1, startsAt: 1 });
appointmentSchema.index(
  { doctorRef: 1, startsAt: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['requested', 'scheduled'] } },
    name: 'one_active_appointment_per_doctor_slot',
  },
);
appointmentSchema.index({ patientRef: 1, startsAt: -1 });
appointmentSchema.index({ hospitalRef: 1, status: 1, startsAt: 1 });
appointmentSchema.index({ hospitalRef: 1, department: 1, startsAt: 1 });

export const Appointment = registerModel('Appointment', appointmentSchema);
