import express, { Router } from 'express';
import {
  chatWithAiDoctor,
  createAiDoctorSummary,
  getAiDoctorHistorySession,
  getAiDoctorStatus,
  listAiDoctorHistory,
  submitAiDoctorFeedback,
  synthesizeAiSpeech,
  transcribeAiSpeech,
  voiceWithAiDoctor,
} from '../controllers/aiController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  aiDoctorChatSchema,
  aiDoctorFeedbackSchema,
  aiDoctorSessionBodySchema,
  aiDoctorSessionQuerySchema,
  aiDoctorTextToSpeechSchema,
  aiSessionIdSchema,
} from '../validators/aiValidators.js';
import { rateLimit } from 'express-rate-limit';

const router = Router();
const aiLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const secure = [authenticate, authorize('patient'), aiLimit];
const audioParser = express.raw({
  type: ['audio/webm', 'audio/ogg', 'audio/mp4'],
  limit: '5mb',
});

router.get('/status', ...secure, getAiDoctorStatus);
router.post('/chat', ...secure, validateRequest(aiDoctorChatSchema), chatWithAiDoctor);
router.post(
  '/voice',
  ...secure,
  validateRequest(aiDoctorSessionQuerySchema, 'query'),
  audioParser,
  voiceWithAiDoctor,
);
router.post(
  '/speech-to-text',
  ...secure,
  validateRequest(aiDoctorSessionQuerySchema, 'query'),
  audioParser,
  transcribeAiSpeech,
);
router.post(
  '/text-to-speech',
  ...secure,
  validateRequest(aiDoctorTextToSpeechSchema),
  synthesizeAiSpeech,
);
router.get('/history', ...secure, listAiDoctorHistory);
router.get(
  '/history/:id',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  getAiDoctorHistorySession,
);
router.post(
  '/summary',
  ...secure,
  validateRequest(aiDoctorSessionBodySchema),
  createAiDoctorSummary,
);
router.post(
  '/feedback',
  ...secure,
  validateRequest(aiDoctorFeedbackSchema),
  submitAiDoctorFeedback,
);

export default router;
