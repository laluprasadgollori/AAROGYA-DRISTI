import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { syncBatch } from '../controllers/syncController.js';
import { authenticateOptional } from '../middleware/authenticateOptional.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { syncBatchSchema } from '../validators/syncValidators.js';

const router = Router();
const syncLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

router.post(
  '/sync/batch',
  syncLimit,
  authenticateOptional,
  validateRequest(syncBatchSchema),
  syncBatch,
);

export default router;
