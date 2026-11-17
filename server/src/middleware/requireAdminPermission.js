import { adminPermissionMatrix } from '../config/adminPermissions.js';

export function requireAdminPermission(permission) {
  const definition = adminPermissionMatrix.find((entry) => entry.key === permission);
  if (!definition) throw new Error(`Unknown admin permission: ${permission}`);

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'Sign in to continue.',
          requestId: req.id,
        },
      });
    }

    if (!definition.roles.includes(req.user.role)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to access this resource.',
          requestId: req.id,
        },
      });
    }
    return next();
  };
}
