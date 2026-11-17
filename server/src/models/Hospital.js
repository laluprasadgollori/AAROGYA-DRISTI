import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const hospitalSchema = createSchema({
  code: { type: String, required: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true, maxlength: 180 },
  type: { type: String, enum: ['phc', 'community_health_centre', 'district_hospital', 'other'] },
  phone: { type: String, trim: true, maxlength: 20 },
  contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
  contactPerson: { type: String, trim: true, maxlength: 120 },
  facilities: [{ type: String, trim: true, maxlength: 100 }],
  address: {
    village: { type: String, trim: true, maxlength: 120 },
    city: { type: String, trim: true, maxlength: 120 },
    mandal: { type: String, trim: true, maxlength: 120 },
    district: { type: String, trim: true, maxlength: 120 },
    state: { type: String, trim: true, maxlength: 120, default: 'Andhra Pradesh' },
    pinCode: { type: String, trim: true, match: /^\d{6}$/ },
  },
  openingHours: {
    monday: { type: String, trim: true, maxlength: 80 },
    tuesday: { type: String, trim: true, maxlength: 80 },
    wednesday: { type: String, trim: true, maxlength: 80 },
    thursday: { type: String, trim: true, maxlength: 80 },
    friday: { type: String, trim: true, maxlength: 80 },
    saturday: { type: String, trim: true, maxlength: 80 },
    sunday: { type: String, trim: true, maxlength: 80 },
  },
  departments: [{ type: String, trim: true, maxlength: 100 }],
  location: {
    type: { type: String, enum: ['Point'] },
    coordinates: {
      type: [Number],
      validate: {
        validator: (coordinates) =>
          coordinates.length === 2 &&
          coordinates[0] >= -180 &&
          coordinates[0] <= 180 &&
          coordinates[1] >= -90 &&
          coordinates[1] <= 90,
        message: 'Hospital coordinates must be longitude and latitude.',
      },
    },
  },
  isActive: { type: Boolean, default: true },
  isVerified: { type: Boolean, default: false, index: true },
  verifiedAt: { type: Date },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  isSynthetic: { type: Boolean, default: false, index: true },
});

hospitalSchema.index({ code: 1 }, { unique: true });
hospitalSchema.index({ name: 'text', 'address.district': 'text' });
hospitalSchema.index({ location: '2dsphere' }, { sparse: true });

export const Hospital = registerModel('Hospital', hospitalSchema);
