import mongoose from 'mongoose';
import { addAppendOnlyGuards, createSchema, registerModel } from './modelUtils.js';

const specialistConsultationNoteSchema = createSchema({
  consultationRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Consultation',
    required: true,
    index: true,
  },
  patientRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
    index: true,
  },
  clinicianRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  date: {
    type: Date,
    required: true,
    default: Date.now,
  },
  notes: {
    type: String,
    required: true,
    trim: true,
    maxlength: 5000,
  },
  outcome: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  nextAction: {
    type: String,
    trim: true,
    maxlength: 1000,
  },
  isSynthetic: {
    type: Boolean,
    default: false,
  },
});

specialistConsultationNoteSchema.index({ consultationRef: 1, date: -1 });
specialistConsultationNoteSchema.index({ patientRef: 1, date: -1 });
specialistConsultationNoteSchema.index({ clinicianRef: 1, date: -1 });
addAppendOnlyGuards(specialistConsultationNoteSchema);

export const SpecialistConsultationNote = registerModel(
  'SpecialistConsultationNote',
  specialistConsultationNoteSchema,
);
