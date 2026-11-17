import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';
import { doctorTypes } from './modelEnums.js';

const doctorProfileSchema = createSchema({
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  doctorType: { type: String, required: true, enum: doctorTypes },
  registrationNumber: { type: String, trim: true, maxlength: 60 },
  qualification: { type: String, trim: true, maxlength: 160 },
  department: { type: String, trim: true, maxlength: 100 },
  experienceYears: { type: Number, min: 0, max: 80 },
  hospitalRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true },
  specialities: [{ type: String, trim: true, maxlength: 100 }],
  languages: { type: [{ type: String, enum: ['en', 'te'] }], default: ['en'] },
  isActive: { type: Boolean, default: true },
  isVerified: { type: Boolean, default: false, index: true },
  verifiedAt: { type: Date },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  isSynthetic: { type: Boolean, default: false, index: true },
});

doctorProfileSchema.index({ hospitalRef: 1, doctorType: 1, isActive: 1 });

export const DoctorProfile = registerModel('DoctorProfile', doctorProfileSchema);
