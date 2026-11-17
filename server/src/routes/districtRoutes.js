import { Router } from 'express';
import {
  exportDistrictAggregate,
  getDistrictDashboard,
} from '../controllers/navigationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { districtQuerySchema } from '../validators/navigationValidators.js';

const router = Router();
const districtAccess = [authenticate, authorize('district_officer', 'super_admin')];

router.get(
  '/district/dashboard',
  ...districtAccess,
  validateRequest(districtQuerySchema, 'query'),
  getDistrictDashboard,
);
router.get(
  '/district/export.csv',
  ...districtAccess,
  validateRequest(districtQuerySchema, 'query'),
  exportDistrictAggregate,
);

export default router;
