import mongoose from 'mongoose';
import { createSchema, registerModel } from './modelUtils.js';

const captionTrackSchema = new mongoose.Schema(
  {
    language: { type: String, required: true, enum: ['en', 'te'] },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
      match: /^(?:https:\/\/|\/(?!\/))/,
    },
  },
  { _id: false },
);

const healthContentSchema = createSchema({
  slug: { type: String, required: true, trim: true, lowercase: true, match: /^[a-z0-9-]+$/ },
  language: { type: String, required: true, enum: ['en', 'te'] },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  body: { type: String, required: true, trim: true, maxlength: 30000 },
  mediaUrl: { type: String, trim: true, maxlength: 2048 },
  captions: { type: [captionTrackSchema], default: [] },
  department: { type: String, trim: true, maxlength: 120 },
  category: {
    type: String,
    required: true,
    enum: ['prevention', 'symptoms', 'screening', 'care', 'wellbeing'],
  },
  authorRef: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
  publishedAt: { type: Date },
  isSynthetic: { type: Boolean, default: false },
});

healthContentSchema.index({ slug: 1, language: 1 }, { unique: true });
healthContentSchema.index({ status: 1, language: 1, category: 1, publishedAt: -1 });
healthContentSchema.index({ status: 1, language: 1, department: 1, publishedAt: -1 });
healthContentSchema.index({ title: 'text', body: 'text' });

export const HealthContent = registerModel('HealthContent', healthContentSchema);
