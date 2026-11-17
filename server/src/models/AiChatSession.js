import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const chatMessageSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: ['user', 'assistant'] },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    source: { type: String, enum: ['online_ai'], required: true, default: 'online_ai' },
    isAiAssistant: { type: Boolean, required: true, default: false },
    advisoryOnly: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: true },
);

const aiChatSessionSchema = createSchema({
  patientRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  userRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  consentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Consent', required: true },
  status: { type: String, enum: ['active', 'closed'], default: 'active' },
  messages: { type: [chatMessageSchema], default: [] },
  language: { type: String, required: true, match: /^[a-z]{2,3}(?:-[A-Z]{2})?$/, default: 'en' },
  structuredState: {
    concerns: { type: [String], default: [] },
    symptoms: { type: [String], default: [] },
    answeredQuestions: { type: [String], default: [] },
    informationShared: { type: [String], default: [] },
    suggestedNextSteps: { type: [String], default: [] },
  },
  feedback: {
    rating: { type: String, enum: ['helpful', 'not_helpful'] },
    comment: { type: String, trim: true, maxlength: 500 },
    submittedAt: { type: Date },
  },
  expiresAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

aiChatSessionSchema.pre('validate', function validateAssistantMessages() {
  for (const [index, message] of this.messages.entries()) {
    if (message.role === 'assistant' && (!message.isAiAssistant || !message.advisoryOnly)) {
      this.invalidate(
        `messages.${index}`,
        'Assistant messages must identify as AI and remain advisory only.',
      );
    }
    if (message.role === 'user' && message.isAiAssistant) {
      this.invalidate(`messages.${index}.isAiAssistant`, 'User messages cannot be AI messages.');
    }
  }
});
aiChatSessionSchema.index({ userRef: 1, status: 1, updatedAt: -1 });
aiChatSessionSchema.index({ patientRef: 1, createdAt: -1 });

export const AiChatSession = registerModel('AiChatSession', aiChatSessionSchema);
