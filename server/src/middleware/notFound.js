import { HttpError } from '../utils/httpError.js';

export function notFound(req, res, next) {
  next(
    new HttpError(
      404,
      'The requested resource was not found. Check the URL and try again.',
      'NOT_FOUND',
    ),
  );
}
