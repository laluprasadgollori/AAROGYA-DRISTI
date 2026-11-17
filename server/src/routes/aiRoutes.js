import { Router } from 'express';
import {
  attachAiSummary,
  downloadAiSummary,
  endAiSession,
  getDoctorAiSummary,
  getAiSummary,
  listAiSessions,
  listAiLanguages,
  startAiSession,
  streamAiMessage,
  synthesizeAiSpeech,
  transcribeAiSpeech,
} from '../controllers/aiController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  aiAttachSchema,
  aiAppointmentParamSchema,
  aiMessageSchema,
  aiSessionIdSchema,
  aiSessionStartSchema,
  aiSpeechTextSchema,
} from '../validators/aiValidators.js';
import { rateLimit } from 'express-rate-limit';
import express from 'express';
import { getAiModelTransparency } from '../controllers/aiTransparencyController.js';

const router = Router();
const aiLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const secure = [authenticate, authorize('patient'), aiLimit];
router.get(
  '/model-transparency',
  authenticate,
  authorize('doctor', 'super_admin'),
  aiLimit,
  getAiModelTransparency,
);
const audioParser = express.raw({
  type: ['audio/webm', 'audio/ogg', 'audio/mp4'],
  limit: '5mb',
});

router.post('/sessions', ...secure, validateRequest(aiSessionStartSchema), startAiSession);
router.get('/languages', ...secure, listAiLanguages);
router.get('/sessions', ...secure, listAiSessions);
router.post(
  '/sessions/:id/speech-to-text',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  audioParser,
  transcribeAiSpeech,
);
router.post(
  '/sessions/:id/text-to-speech',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  validateRequest(aiSpeechTextSchema),
  synthesizeAiSpeech,
);
router.post(
  '/sessions/:id/message',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  validateRequest(aiMessageSchema),
  streamAiMessage,
);
router.get(
  '/doctor/appointments/:appointmentId/summary',
  authenticate,
  authorize('doctor'),
  aiLimit,
  validateRequest(aiAppointmentParamSchema, 'params'),
  getDoctorAiSummary,
);
router.post(
  '/sessions/:id/end',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  endAiSession,
);
router.get(
  '/sessions/:id/summary',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  getAiSummary,
);
router.get(
  '/sessions/:id/summary.pdf',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  downloadAiSummary,
);
router.post(
  '/sessions/:id/attach',
  ...secure,
  validateRequest(aiSessionIdSchema, 'params'),
  validateRequest(aiAttachSchema),
  attachAiSummary,
);

export default router;
