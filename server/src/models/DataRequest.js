import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const dataRequestSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requestType: { type: String, enum: ['correction', 'erasure'], required: true },
  payloadCiphertext: { type: String, select: false },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'completed'],
    default: 'pending',
    index: true,
  },
  decisionBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decidedAt: { type: Date },
  decisionReason: { type: String, maxlength: 500 },
  completedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

dataRequestSchema.index(
  { patientRef: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);

export const DataRequest = registerModel('DataRequest', dataRequestSchema);
