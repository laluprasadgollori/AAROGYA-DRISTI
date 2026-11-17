import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const careAssignmentSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  assigneeRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active' },
  assignedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

careAssignmentSchema.index({ assigneeRef: 1, status: 1, updatedAt: -1 });
careAssignmentSchema.index({ patientRef: 1, status: 1 });
careAssignmentSchema.index(
  { patientRef: 1, assigneeRef: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);

export const CareAssignment = registerModel('CareAssignment', careAssignmentSchema);
