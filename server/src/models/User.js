import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';
import { doctorTypes, roles } from './modelEnums.js';

const userSchema = createSchema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  phone: { type: String, trim: true, maxlength: 20 },
  phoneVerified: { type: Boolean, default: false },
  role: { type: String, required: true, enum: roles, index: true },
  doctorType: { type: String, enum: doctorTypes },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' },
  passwordHash: { type: String, select: false, minlength: 20 },
  mustChangePassword: { type: Boolean, default: false },
  failedLoginAttempts: { type: Number, min: 0, default: 0, select: false },
  lockUntil: { type: Date, select: false },
  mfaEnabled: { type: Boolean, default: false },
  mfaSecret: { type: String, select: false },
  pendingMfaSecret: { type: String, select: false },
  mfaBackupCodeHashes: { type: [String], select: false, default: [] },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpiresAt: { type: Date, select: false },
  isActive: { type: Boolean, default: true, index: true },
  isSynthetic: { type: Boolean, default: false, index: true },
});

userSchema.pre('validate', function validateDoctorType(next) {
  if (this.role === 'doctor' && !this.doctorType) {
    this.invalidate('doctorType', 'Doctor accounts require a doctorType.');
  }
  if (this.role !== 'doctor' && this.doctorType) {
    this.invalidate('doctorType', 'Only doctor accounts may have a doctorType.');
  }
  if (this.role === 'hospital_admin' && !this.hospitalRef) {
    this.invalidate('hospitalRef', 'Hospital administrators must be assigned to a hospital.');
  }
  next();
});

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, isActive: 1 });

export const User = registerModel('User', userSchema);
