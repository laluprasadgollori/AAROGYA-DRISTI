import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  decideDataRequest,
  getRetentionPolicy,
  listDataRequests,
  updateRetentionPolicy,
} from '../controllers/governanceController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { idParamSchema } from '../validators/patientValidators.js';
import {
  privacyDecisionSchema,
  retentionPolicySchema,
} from '../validators/governanceValidators.js';

const router = Router();
const adminOnly = [authenticate, authorize('super_admin')];
const adminWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

router.get('/privacy/requests', ...adminOnly, listDataRequests);
router.post(
  '/privacy/requests/:id/decision',
  ...adminOnly,
  adminWriteLimit,
  validateRequest(idParamSchema, 'params'),
  validateRequest(privacyDecisionSchema),
  decideDataRequest,
);
router.get('/retention-policy', ...adminOnly, getRetentionPolicy);
router.put(
  '/retention-policy',
  ...adminOnly,
  adminWriteLimit,
  validateRequest(retentionPolicySchema),
  updateRetentionPolicy,
);

export default router;
