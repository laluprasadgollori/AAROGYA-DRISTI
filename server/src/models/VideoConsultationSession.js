import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const videoConsultationSessionSchema = createSchema({
  appointmentRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Appointment',
    required: true,
  },
  provider: { type: String, enum: ['daily', 'jitsi', 'livekit', 'twilio'], required: true },
  providerRoomName: { type: String, required: true, trim: true, maxlength: 128 },
  providerRoomUrl: { type: String, required: true, trim: true, maxlength: 500 },
  consultationRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Consultation' },
  status: {
    type: String,
    enum: ['ready', 'in_progress', 'ending', 'completed'],
    default: 'ready',
    required: true,
  },
  startedAt: { type: Date },
  endedAt: { type: Date },
  participants: [
    {
      userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      consentedAt: { type: Date, required: true },
      lastJoinedAt: { type: Date },
      lastLeftAt: { type: Date },
    },
  ],
});

videoConsultationSessionSchema.index({ appointmentRef: 1 }, { unique: true });

export const VideoConsultationSession = registerModel(
  'VideoConsultationSession',
  videoConsultationSessionSchema,
);
