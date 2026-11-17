import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const learningProgressSchema = createSchema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'HealthContent', required: true },
  progressPercent: { type: Number, min: 0, max: 100, default: 0 },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

learningProgressSchema.index({ userRef: 1, contentRef: 1 }, { unique: true });
learningProgressSchema.index({ userRef: 1, completedAt: 1 });

export const LearningProgress = registerModel('LearningProgress', learningProgressSchema);
