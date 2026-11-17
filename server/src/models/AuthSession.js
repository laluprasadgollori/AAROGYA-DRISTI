import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const authSessionSchema = createSchema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  refreshTokenHash: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now, immutable: true },
  lastActivityAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date },
  revokeReason: { type: String, maxlength: 80 },
  isDemoSession: { type: Boolean, default: false },
  ipAddress: { type: String, trim: true, maxlength: 64 },
  userAgent: { type: String, trim: true, maxlength: 512 },
});

authSessionSchema.index({ userRef: 1, revokedAt: 1, lastActivityAt: -1 });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = registerModel('AuthSession', authSessionSchema);
