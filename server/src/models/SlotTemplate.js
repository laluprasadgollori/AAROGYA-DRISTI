import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const slotTemplateSchema = createSchema({
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  doctorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  department: { type: String, trim: true, required: true, maxlength: 100 },
  weekdays: [{ type: Number, min: 0, max: 6 }],
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  slotLengthMinutes: { type: Number, required: true, min: 5, max: 240 },
  capacity: { type: Number, required: true, min: 1, max: 1, default: 1 },
  isActive: { type: Boolean, default: true },
  isSynthetic: { type: Boolean, default: false },
});

slotTemplateSchema.index({ hospitalRef: 1, isActive: 1, department: 1 });
slotTemplateSchema.index({ doctorRef: 1, isActive: 1, weekdays: 1 });

export const SlotTemplate = registerModel('SlotTemplate', slotTemplateSchema);
