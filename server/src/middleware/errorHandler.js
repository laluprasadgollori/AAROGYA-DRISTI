export function errorHandler(error, req, res, _next) {
  const statusCode = Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500;
  const isServerError = statusCode >= 500;
  const isServiceUnavailable = statusCode === 503;

  req.log?.[isServerError ? 'error' : 'warn'](
    {
      requestId: req.id,
      statusCode,
      errorName: error.name,
      errorCode: error.code,
      ...(error.name === 'StrictModeError' && error.path ? { errorPath: error.path } : {}),
    },
    'Request failed',
  );

  res.status(statusCode).json({
    error: {
      code:
        isServerError && !isServiceUnavailable ? 'INTERNAL_ERROR' : error.code || 'REQUEST_FAILED',
      message:
        isServerError && !isServiceUnavailable
          ? 'Something went wrong. Please try again later or contact support.'
          : statusCode === 413
            ? 'The uploaded file is too large. Choose a smaller file and try again.'
            : statusCode === 400
              ? 'The request could not be read. Check the information and try again.'
              : error.message,
      requestId: req.id,
    },
  });
}
