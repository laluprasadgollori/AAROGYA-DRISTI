import { Hospital } from '../models/Hospital.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const requireActiveHospital = asyncHandler(async (req, res, next) => {
  if (req.user.role === 'super_admin') return next();

  const active = await Hospital.exists({ _id: req.user.hospitalRef, isActive: true });
  if (!active) {
    return res.status(403).json({
      error: {
        code: 'HOSPITAL_INACTIVE',
        message: 'Your hospital is inactive. Contact a platform administrator.',
        requestId: req.id,
      },
    });
  }
  return next();
});
