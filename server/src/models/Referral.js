import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

export function generateReferralReference() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `REF-${timestamp}-${random}`;
}

const referralSchema = createSchema({
  referenceNumber: { type: String, trim: true, unique: true, sparse: true },
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  screeningRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Screening' },
  clinicalReviewRef: { type: mongoose.Schema.Types.ObjectId, ref: 'ClinicalReview' },
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  destinationName: { type: String, trim: true, maxlength: 180 },
  specialty: { type: String, trim: true, maxlength: 180 },
  reason: { type: String, required: true, trim: true, maxlength: 1500 },
  priority: {
    type: String,
    enum: ['routine', 'specialist', 'urgent', 'priority'],
    default: 'routine',
  },
  urgency: { type: String, enum: ['routine', 'priority'], default: 'routine' },
  ruleSuggestion: {
    suggestedPriority: { type: String },
    reason: { type: String },
    isDiagnosis: { type: Boolean, default: false },
    evaluatedAt: { type: Date },
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'scheduled', 'completed', 'declined', 'cancelled'],
    default: 'pending',
  },
  specialistAssessment: {
    status: {
      type: String,
      enum: ['pending', 'scheduled', 'completed', 'not_required'],
      default: 'pending',
    },
    completedAt: { type: Date },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  notes: { type: String, trim: true, maxlength: 2000 },
  referredAt: { type: Date, default: Date.now },
  reviewDueAt: { type: Date },
  reviewEscalatedAt: { type: Date },
  appointmentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
  isSynthetic: { type: Boolean, default: false },
});

referralSchema.pre('validate', function syncFields(next) {
  if (!this.referenceNumber) {
    this.referenceNumber = generateReferralReference();
  }
  if (this.priority === 'urgent' || this.priority === 'specialist') {
    this.urgency = 'priority';
  } else if (this.priority === 'routine') {
    this.urgency = 'routine';
  } else if (this.urgency === 'priority' && !this.priority) {
    this.priority = 'urgent';
  }
  next();
});

referralSchema.index({ status: 1, urgency: 1, referredAt: 1 });
referralSchema.index({ patientRef: 1, referredAt: -1 });
referralSchema.index({ hospitalRef: 1, status: 1, referredAt: 1 });

export const Referral = registerModel('Referral', referralSchema);
