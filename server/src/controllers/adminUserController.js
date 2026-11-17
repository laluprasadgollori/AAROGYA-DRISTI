import { createStaffAccount } from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createStaffUser = asyncHandler(async (req, res) => {
  const result = await createStaffAccount(req.body, req.user, req);
  res.status(201).json({
    ...result,
    message:
      'Account created. Share the temporary password securely; the user must change it at first sign-in.',
  });
});
