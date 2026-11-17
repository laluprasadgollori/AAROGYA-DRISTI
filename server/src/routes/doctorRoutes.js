import { Router } from 'express';
import {
  cancelConsultation,
  completeSpecialistAssessment,
  confirmConsultation,
  createPrescription,
  createReferral,
  getConsultationNotes,
  getDoctorCase,
  getDoctorMedia,
  getDoctorQueue,
  getReferralSlip,
  requestConsultation,
  rescheduleConsultation,
  reviewDoctorCase,
  saveConsultationNotes,
  updateReferral,
} from '../controllers/doctorController.js';
import {
  getDoctorDashboard,
  listDoctorAccess,
  listDoctorPatients,
} from '../controllers/doctorAccessController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  consultationNotesSchema,
  createPrescriptionSchema,
  createReferralSchema,
  doctorCaseParamSchema,
  doctorQueueQuerySchema,
  requestConsultationSchema,
  rescheduleConsultationSchema,
  specialistAssessmentSchema,
  reviewDoctorCaseSchema,
  updateReferralSchema,
} from '../validators/doctorValidators.js';
import { idParamSchema } from '../validators/patientValidators.js';

const router = Router();

router.post(
  '/prescriptions',
  authenticate,
  authorize('doctor'),
  validateRequest(createPrescriptionSchema),
  createPrescription,
);

router.get('/doctors/dashboard', authenticate, authorize('doctor'), getDoctorDashboard);
router.get('/doctors/patients', authenticate, authorize('doctor'), listDoctorPatients);
router.get('/consents/doctor/access', authenticate, authorize('doctor'), listDoctorAccess);

router.get(
  '/doctor/queue',
  authenticate,
  authorize('doctor'),
  validateRequest(doctorQueueQuerySchema, 'query'),
  getDoctorQueue,
);
router.get(
  '/doctor/cases/:id',
  authenticate,
  authorize('doctor'),
  validateRequest(doctorCaseParamSchema, 'params'),
  getDoctorCase,
);
router.get(
  '/doctor/media/:id',
  authenticate,
  authorize('doctor', 'health_worker', 'navigator'),
  validateRequest(idParamSchema, 'params'),
  getDoctorMedia,
);
router.post(
  '/doctor/cases/:id/review',
  authenticate,
  authorize('doctor'),
  validateRequest(doctorCaseParamSchema, 'params'),
  validateRequest(reviewDoctorCaseSchema),
  reviewDoctorCase,
);

router.post(
  '/referrals',
  authenticate,
  authorize('doctor'),
  validateRequest(createReferralSchema),
  createReferral,
);
router.patch(
  '/referrals/:id',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(updateReferralSchema),
  updateReferral,
);
router.patch(
  '/referrals/:id/specialist-assessment',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(specialistAssessmentSchema),
  completeSpecialistAssessment,
);
router.get(
  '/referrals/:id/slip',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  getReferralSlip,
);

router.post(
  '/consultations/request',
  authenticate,
  authorize('patient'),
  validateRequest(requestConsultationSchema),
  requestConsultation,
);
router.post(
  '/consultations/:id/confirm',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  confirmConsultation,
);
router.patch(
  '/consultations/:id/reschedule',
  authenticate,
  authorize('doctor', 'patient'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(rescheduleConsultationSchema),
  rescheduleConsultation,
);
router.patch(
  '/consultations/:id/cancel',
  authenticate,
  authorize('doctor', 'patient'),
  validateRequest(idParamSchema, 'params'),
  cancelConsultation,
);
router.post(
  '/consultations/:id/notes',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(consultationNotesSchema),
  saveConsultationNotes,
);
router.get(
  '/consultations/:id/notes',
  authenticate,
  authorize('doctor'),
  validateRequest(idParamSchema, 'params'),
  getConsultationNotes,
);

export default router;
