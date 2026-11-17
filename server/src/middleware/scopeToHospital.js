import mongoose from 'mongoose';

export function scopeToHospital(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Sign in to continue.',
        requestId: req.id,
      },
    });
  }

  if (req.user.role === 'super_admin') {
    req.hospitalFilter = {};
    return next();
  }

  if (req.user.role !== 'hospital_admin' || !mongoose.isValidObjectId(req.user.hospitalRef)) {
    return res.status(403).json({
      error: {
        code: 'HOSPITAL_SCOPE_FORBIDDEN',
        message: 'A hospital administrator account is required for this resource.',
        requestId: req.id,
      },
    });
  }

  const requestedHospital = req.params.hospitalId || req.query.hospitalRef || req.body?.hospitalRef;
  if (requestedHospital && String(requestedHospital) !== String(req.user.hospitalRef)) {
    return res.status(403).json({
      error: {
        code: 'HOSPITAL_SCOPE_FORBIDDEN',
        message: 'You can access records only for your own hospital.',
        requestId: req.id,
      },
    });
  }

  req.hospitalFilter = { hospitalRef: req.user.hospitalRef };
  return next();
}
