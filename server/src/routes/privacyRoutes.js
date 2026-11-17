import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createDataRequest,
  getOwnAccessHistory,
  grantConsent,
  listOwnDataRequests,
  listConsents,
  requestBreakGlass,
  withdrawConsent,
} from '../controllers/governanceController.js';
import {
  approveDoctorAccess,
  listPatientDoctorAccess,
  rejectDoctorAccess,
  requestDoctorAccess,
  revokeDoctorAccess,
} from '../controllers/doctorAccessController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  breakGlassSchema,
  consentCreateSchema,
  consentIdSchema,
  consentQuerySchema,
  dataRequestSchema,
  doctorAccessRequestSchema,
} from '../validators/governanceValidators.js';

const router = Router();
const privacyWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const clinicalRoles = ['patient', 'doctor', 'health_worker', 'navigator'];

router.post(
  '/consents/request',
  authenticate,
  authorize('doctor'),
  privacyWriteLimit,
  validateRequest(doctorAccessRequestSchema),
  requestDoctorAccess,
);
router.get(
  '/consents/patient',
  authenticate,
  authorize('patient'),
  listPatientDoctorAccess,
);
router.patch(
  '/consents/:id/approve',
  authenticate,
  authorize('patient'),
  privacyWriteLimit,
  validateRequest(consentIdSchema, 'params'),
  approveDoctorAccess,
);
router.patch(
  '/consents/:id/reject',
  authenticate,
  authorize('patient'),
  privacyWriteLimit,
  validateRequest(consentIdSchema, 'params'),
  rejectDoctorAccess,
);
router.patch(
  '/consents/:id/revoke',
  authenticate,
  authorize('patient'),
  privacyWriteLimit,
  validateRequest(consentIdSchema, 'params'),
  revokeDoctorAccess,
);

router.get(
  '/consents',
  authenticate,
  authorize(...clinicalRoles),
  validateRequest(consentQuerySchema, 'query'),
  listConsents,
);
router.post(
  '/consents',
  authenticate,
  authorize(...clinicalRoles),
  privacyWriteLimit,
  validateRequest(consentCreateSchema),
  grantConsent,
);
router.patch(
  '/consents/:id/withdraw',
  authenticate,
  authorize(...clinicalRoles),
  privacyWriteLimit,
  validateRequest(consentIdSchema, 'params'),
  withdrawConsent,
);
router.post(
  '/access/break-glass',
  authenticate,
  authorize('doctor', 'health_worker'),
  privacyWriteLimit,
  validateRequest(breakGlassSchema),
  requestBreakGlass,
);
router.get('/patients/me/access-history', authenticate, authorize('patient'), getOwnAccessHistory);
router.post(
  '/privacy/requests',
  authenticate,
  authorize('patient'),
  privacyWriteLimit,
  validateRequest(dataRequestSchema),
  createDataRequest,
);
router.get('/privacy/requests/me', authenticate, authorize('patient'), listOwnDataRequests);

export default router;
