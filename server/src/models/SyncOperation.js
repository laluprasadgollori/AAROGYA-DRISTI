import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const syncOperationSchema = createSchema({
  clientOpId: { type: String, required: true, trim: true, minlength: 8, maxlength: 160 },
  actorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  operation: { type: String, required: true, enum: ['create', 'update'] },
  entityType: { type: String, required: true, trim: true, maxlength: 100 },
  entityId: { type: String, trim: true, maxlength: 120 },
  payloadHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  status: {
    type: String,
    enum: ['queued', 'processing', 'completed', 'failed', 'conflict'],
    default: 'queued',
  },
  submittedAt: { type: Date, required: true, default: Date.now },
  completedAt: { type: Date },
  failureCode: { type: String, trim: true, maxlength: 80 },
  failureMessage: { type: String, trim: true, maxlength: 300 },
  resourceType: { type: String, trim: true, maxlength: 100 },
  resourceId: { type: String, trim: true, maxlength: 120 },
  isSynthetic: { type: Boolean, default: false },
});

syncOperationSchema.index({ clientOpId: 1 }, { unique: true });
syncOperationSchema.index({ actorRef: 1, status: 1, createdAt: 1 });

export const SyncOperation = registerModel('SyncOperation', syncOperationSchema);
