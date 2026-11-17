import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const prescriptionItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    instructions: { type: String, required: true, trim: true, maxlength: 500 },
    duration: { type: String, trim: true, maxlength: 120 },
  },
  { _id: false },
);

const prescriptionSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  clinicianRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clinicianName: { type: String, trim: true, maxlength: 120 },
  issuedAt: { type: Date, required: true, default: Date.now },
  items: { type: [prescriptionItemSchema], required: true, validate: (items) => items.length > 0 },
  notes: { type: String, trim: true, maxlength: 1000 },
  isSynthetic: { type: Boolean, default: false },
});

prescriptionSchema.index({ patientRef: 1, issuedAt: -1 });

export const Prescription = registerModel('Prescription', prescriptionSchema);
