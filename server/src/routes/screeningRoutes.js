import express, { Router } from 'express';
import {
  createScreening,
  getScreeningReviewContext,
  listAssignedScreeningPatients,
  listAssignedScreenings,
  signScreeningReview,
} from '../controllers/screeningController.js';
import {
  assessScreeningImage,
  createInvestigation,
  findRegistrationDuplicates,
  getScreeningImagingConsent,
  getAssignedCaseTimeline,
  getDiagnosticQueue,
  registerScreeningPatient,
  updateInvestigation,
  uploadInvestigationReport,
  uploadScreeningImage,
} from '../controllers/oralScreeningController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  clinicalScreeningReviewSchema,
  createScreeningSchema,
  screeningIdParamSchema,
} from '../validators/screeningValidators.js';
import { rateLimit } from 'express-rate-limit';
import { idParamSchema } from '../validators/patientValidators.js';
import {
  duplicateCheckSchema,
  investigationCreateSchema,
  investigationIdParamSchema,
  investigationUpdateSchema,
  registerScreeningPatientSchema,
  screeningMediaParamsSchema,
} from '../validators/oralScreeningValidators.js';

const router = Router();
const screeningWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const assignedCareRoles = ['health_worker', 'doctor'];
const imageRawParser = express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp'],
  limit: '10mb',
});
const reportRawParser = express.raw({
  type: ['application/pdf', 'image/jpeg', 'image/png'],
  limit: '10mb',
});

router.post(
  '/screening-patients/duplicates',
  authenticate,
  authorize('health_worker'),
  screeningWriteLimit,
  validateRequest(duplicateCheckSchema),
  findRegistrationDuplicates,
);
router.post(
  '/screening-patients',
  authenticate,
  authorize('health_worker'),
  screeningWriteLimit,
  validateRequest(registerScreeningPatientSchema),
  registerScreeningPatient,
);

router.get(
  '/screenings/assigned-patients',
  authenticate,
  authorize(...assignedCareRoles, 'navigator'),
  listAssignedScreeningPatients,
);
router.get('/screenings', authenticate, authorize(...assignedCareRoles), listAssignedScreenings);
router.post(
  '/screenings',
  authenticate,
  authorize('health_worker'),
  screeningWriteLimit,
  validateRequest(createScreeningSchema),
  createScreening,
);
router.post(
  '/screenings/:id/media',
  authenticate,
  authorize('health_worker'),
  screeningWriteLimit,
  validateRequest(screeningMediaParamsSchema, 'params'),
  imageRawParser,
  uploadScreeningImage,
);
router.get(
  '/screenings/:id/imaging-consent',
  authenticate,
  authorize('health_worker'),
  validateRequest(screeningMediaParamsSchema, 'params'),
  getScreeningImagingConsent,
);
router.post(
  '/screenings/:id/media/:mediaId/assess',
  authenticate,
  authorize('health_worker', 'doctor'),
  screeningWriteLimit,
  validateRequest(
    screeningMediaParamsSchema.extend({ mediaId: screeningMediaParamsSchema.shape.id }),
    'params',
  ),
  assessScreeningImage,
);
router.get(
  '/screening-patients/:id/timeline',
  authenticate,
  authorize('health_worker', 'doctor', 'navigator'),
  validateRequest(idParamSchema, 'params'),
  getAssignedCaseTimeline,
);
router.get('/diagnostics', authenticate, authorize('doctor', 'navigator'), getDiagnosticQueue);
router.post(
  '/diagnostics',
  authenticate,
  authorize('doctor'),
  screeningWriteLimit,
  validateRequest(investigationCreateSchema),
  createInvestigation,
);
router.patch(
  '/diagnostics/:id',
  authenticate,
  authorize('doctor'),
  validateRequest(investigationIdParamSchema, 'params'),
  validateRequest(investigationUpdateSchema),
  updateInvestigation,
);
router.post(
  '/diagnostics/:id/report',
  authenticate,
  authorize('doctor', 'navigator'),
  screeningWriteLimit,
  validateRequest(investigationIdParamSchema, 'params'),
  reportRawParser,
  uploadInvestigationReport,
);
router.get(
  '/screenings/:id',
  authenticate,
  authorize('doctor'),
  validateRequest(screeningIdParamSchema, 'params'),
  getScreeningReviewContext,
);
router.post(
  '/screenings/:id/reviews',
  authenticate,
  authorize('doctor'),
  screeningWriteLimit,
  validateRequest(screeningIdParamSchema, 'params'),
  validateRequest(clinicalScreeningReviewSchema),
  signScreeningReview,
);

export default router;
