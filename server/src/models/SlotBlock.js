import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const slotBlockSchema = createSchema({
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  reason: { type: String, required: true, trim: true, maxlength: 300 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  isSynthetic: { type: Boolean, default: false },
});

slotBlockSchema.index({ hospitalRef: 1, startsAt: 1, endsAt: 1 });
slotBlockSchema.index({ doctorRef: 1, startsAt: 1, endsAt: 1 });

export const SlotBlock = registerModel('SlotBlock', slotBlockSchema);
