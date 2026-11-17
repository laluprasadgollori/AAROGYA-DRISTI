import { Router } from 'express';
import {
  endVideoAppointment,
  getVideoAppointment,
  joinVideoAppointment,
  leaveVideoAppointment,
  listDoctorAppointments,
  saveVideoConsultationNotes,
} from '../controllers/videoController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  idParamSchema,
  videoConsentSchema,
  videoNotesSchema,
} from '../validators/patientValidators.js';
import { rateLimit } from 'express-rate-limit';
import { confirmConsultation } from '../controllers/doctorController.js';

const router = Router();
const videoJoinRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

router.get('/doctor/appointments', authenticate, authorize('doctor'), listDoctorAppointments);
router.patch(
  '/doctor/appointments/:id/confirm',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  confirmConsultation,
);
router.get(
  '/appointments/:id/video-session',
  authenticate,
  authorize('patient', 'doctor'),
  validateRequest(idParamSchema, 'params'),
  getVideoAppointment,
);
router.post(
  '/appointments/:id/video-session',
  authenticate,
  authorize('patient', 'doctor'),
  videoJoinRateLimit,
  validateRequest(idParamSchema, 'params'),
  validateRequest(videoConsentSchema),
  joinVideoAppointment,
);
router.post(
  '/appointments/:id/video-session/leave',
  authenticate,
  authorize('patient', 'doctor'),
  validateRequest(idParamSchema, 'params'),
  leaveVideoAppointment,
);
router.post(
  '/doctor/appointments/:id/video-session/end',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  endVideoAppointment,
);
router.patch(
  '/doctor/appointments/:id/video-session/notes',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(videoNotesSchema),
  saveVideoConsultationNotes,
);

export default router;
