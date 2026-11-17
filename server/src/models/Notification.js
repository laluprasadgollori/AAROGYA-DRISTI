import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const notificationSchema = createSchema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, enum: ['appointment', 'referral', 'task', 'system'] },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  body: { type: String, required: true, trim: true, maxlength: 1000 },
  language: { type: String, enum: ['en', 'te'], default: 'en' },
  readAt: { type: Date },
  expiresAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

notificationSchema.index({ userRef: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });

export const Notification = registerModel('Notification', notificationSchema);
