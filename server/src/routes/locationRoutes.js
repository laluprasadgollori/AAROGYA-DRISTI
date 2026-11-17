import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  getHospitalDetails,
  getHospitalDirections,
  getNearbyHospitals,
  searchHospitals,
} from '../controllers/locationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  locationDirectionsQuerySchema,
  locationHospitalIdSchema,
  locationSearchQuerySchema,
  nearbyHospitalsQuerySchema,
} from '../validators/locationValidators.js';

const router = Router();
const locationLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const secure = [authenticate, authorize('patient'), locationLimit];

router.get(
  '/nearby-hospitals',
  ...secure,
  validateRequest(nearbyHospitalsQuerySchema, 'query'),
  getNearbyHospitals,
);
router.get(
  '/search',
  ...secure,
  validateRequest(locationSearchQuerySchema, 'query'),
  searchHospitals,
);
router.get(
  '/hospital/:id',
  ...secure,
  validateRequest(locationHospitalIdSchema, 'params'),
  getHospitalDetails,
);
router.get(
  '/directions',
  ...secure,
  validateRequest(locationDirectionsQuerySchema, 'query'),
  getHospitalDirections,
);

export default router;
