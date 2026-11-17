import { Router } from 'express';
import {
  addNavigationContact,
  claimNavigationTask,
  createNavigationTask,
  listNavigationTasks,
  updateNavigationTask,
  updateTreatmentMilestones,
  updateTransportSupport,
} from '../controllers/navigationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createNavigationTaskSchema,
  navigationContactSchema,
  navigationQuerySchema,
  navigationTaskParamSchema,
  treatmentMilestonesSchema,
  transportSupportSchema,
  updateNavigationTaskSchema,
} from '../validators/navigationValidators.js';

const router = Router();
const navigatorAccess = [authenticate, authorize('navigator', 'super_admin')];

router.get(
  '/navigation/tasks',
  ...navigatorAccess,
  validateRequest(navigationQuerySchema, 'query'),
  listNavigationTasks,
);
router.post(
  '/navigation/tasks',
  ...navigatorAccess,
  validateRequest(createNavigationTaskSchema),
  createNavigationTask,
);
router.patch(
  '/navigation/tasks/:id',
  ...navigatorAccess,
  validateRequest(navigationTaskParamSchema, 'params'),
  validateRequest(updateNavigationTaskSchema),
  updateNavigationTask,
);
router.post(
  '/navigation/tasks/:id/claim',
  ...navigatorAccess,
  validateRequest(navigationTaskParamSchema, 'params'),
  claimNavigationTask,
);
router.post(
  '/navigation/tasks/:id/contacts',
  ...navigatorAccess,
  validateRequest(navigationTaskParamSchema, 'params'),
  validateRequest(navigationContactSchema),
  addNavigationContact,
);
router.patch(
  '/navigation/tasks/:id/transport',
  ...navigatorAccess,
  validateRequest(navigationTaskParamSchema, 'params'),
  validateRequest(transportSupportSchema),
  updateTransportSupport,
);
router.patch(
  '/navigation/tasks/:id/treatment-milestones',
  ...navigatorAccess,
  validateRequest(navigationTaskParamSchema, 'params'),
  validateRequest(treatmentMilestonesSchema),
  updateTreatmentMilestones,
);

export default router;
