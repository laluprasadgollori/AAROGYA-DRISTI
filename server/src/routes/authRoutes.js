import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  forgotPassword,
  getDemoAccounts,
  getMe,
  logout,
  refresh,
  register,
  resetPasswordHandler,
  signIn,
  setupMfaHandler,
  verifyMfaHandler,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  emailInputSchema,
  loginInputSchema,
  mfaChallengeInputSchema,
  mfaSetupInputSchema,
  registerInputSchema,
  resetPasswordInputSchema,
} from '../validators/authValidators.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'LOGIN_RATE_LIMITED',
      message: 'Too many sign-in attempts. Wait 15 minutes and try again.',
    },
  },
});

const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

router.get('/me', authenticate, getMe);
router.get('/demo-accounts', getDemoAccounts);
router.post('/register', validateRequest(registerInputSchema), register);
router.post('/login', loginLimiter, validateRequest(loginInputSchema), signIn);
router.post('/refresh', refresh);
router.post('/refresh-token', refresh);
router.post('/logout', authenticate, logout);
router.post('/forgot-password', resetLimiter, validateRequest(emailInputSchema), forgotPassword);
router.post(
  '/reset-password',
  resetLimiter,
  validateRequest(resetPasswordInputSchema),
  resetPasswordHandler,
);
router.post('/mfa/setup', validateRequest(mfaSetupInputSchema), setupMfaHandler);
router.post(
  '/mfa/verify',
  loginLimiter,
  validateRequest(mfaChallengeInputSchema),
  verifyMfaHandler,
);

export default router;
