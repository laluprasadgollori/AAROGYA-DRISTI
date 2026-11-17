import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const contactAttemptSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, default: Date.now },
    method: { type: String, enum: ['phone', 'home_visit', 'sms', 'other'], required: true },
    outcome: { type: String, trim: true, required: true, maxlength: 300 },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false },
);

const escalationSchema = new mongoose.Schema(
  {
    notifiedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    notifiedAt: { type: Date, required: true },
    role: { type: String, required: true },
  },
  { _id: false },
);

const navigationTaskSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  scopeHospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    required: true,
    enum: [
      'appointment_follow_up',
      'referral_follow_up',
      'specialist_assessment',
      'investigation',
      'treatment_linkage',
      'transport',
      'other',
    ],
  },
  status: {
    type: String,
    enum: ['open', 'in_progress', 'completed', 'cancelled'],
    default: 'open',
  },
  dueAt: { type: Date, index: true },
  notes: { type: String, trim: true, maxlength: 1500 },
  priority: { type: String, enum: ['urgent', 'priority', 'routine'], default: 'routine' },
  referralRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Referral' },
  investigationRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Investigation' },
  appointmentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
  contactAttempts: { type: [contactAttemptSchema], default: [] },
  transportSupport: {
    distanceKm: { type: Number, min: 0, max: 2000 },
    vehicleNeeded: { type: Boolean, default: false },
    ambulanceNeeded: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['not_requested', 'requested', 'approved', 'arranged', 'declined'],
      default: 'not_requested',
    },
    requestedAt: { type: Date },
  },
  followUpDueAt: { type: Date },
  treatmentMilestones: {
    consultationAt: { type: Date },
    investigationAt: { type: Date },
    reportAt: { type: Date },
    treatmentStartAt: { type: Date },
  },
  escalations: { type: [escalationSchema], default: [] },
  escalationSentAt: { type: Date },
  escalationNotifiedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  completedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

navigationTaskSchema.index({ assignedTo: 1, status: 1, dueAt: 1 });
navigationTaskSchema.index({ patientRef: 1, status: 1 });
navigationTaskSchema.index({ appointmentRef: 1 }, { unique: true, sparse: true });

export const NavigationTask = registerModel('NavigationTask', navigationTaskSchema);
