import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { generateQr, lookupQr, registerFromQr, validateQr } from '../controllers/qrController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authenticateOptional } from '../middleware/authenticateOptional.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  qrGenerateSchema,
  qrLookupSchema,
  qrRegisterSchema,
  qrTokenParamSchema,
} from '../validators/patientValidators.js';

const router = Router();
const qrRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

router.post('/generate', qrRateLimit, authenticateOptional, validateRequest(qrGenerateSchema), generateQr);
router.get('/validate/:token', qrRateLimit, validateRequest(qrTokenParamSchema, 'params'), validateQr);
router.post('/register', qrRateLimit, validateRequest(qrRegisterSchema), registerFromQr);
router.post('/lookup', authenticate, validateRequest(qrLookupSchema), lookupQr);

export default router;
