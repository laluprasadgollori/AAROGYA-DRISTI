import { Router } from 'express';
import {
  changePassword,
  deleteSession,
  getLoginHistory,
  getMe,
  listSessions,
  patchMe,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  changePasswordInputSchema,
  updateProfileInputSchema,
} from '../validators/authValidators.js';

const router = Router();

router.use(authenticate);
router.get('/me', getMe);
router.get('/profile', getMe);
router.patch('/me', validateRequest(updateProfileInputSchema), patchMe);
router.put('/profile', validateRequest(updateProfileInputSchema), patchMe);
router.put('/me', validateRequest(updateProfileInputSchema), patchMe);
router.post('/me/change-password', validateRequest(changePasswordInputSchema), changePassword);
router.get('/me/sessions', listSessions);
router.get('/me/login-history', getLoginHistory);
router.delete('/me/sessions/:id', deleteSession);

export default router;
