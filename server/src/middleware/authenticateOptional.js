import { authenticate } from './authenticate.js';

export function authenticateOptional(req, res, next) {
  if (!req.get('authorization')) return next();
  return authenticate(req, res, next);
}
