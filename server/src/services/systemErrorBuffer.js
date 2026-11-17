const MAX_ERRORS = 100;
const recentErrors = [];

export function recordSystemError(entry) {
  recentErrors.unshift({
    occurredAt: new Date(),
    requestId: entry.requestId,
    method: entry.method,
    path: entry.path,
    statusCode: entry.statusCode,
  });
  if (recentErrors.length > MAX_ERRORS) recentErrors.length = MAX_ERRORS;
}

export function getRecentSystemErrors(limit = 50) {
  return recentErrors.slice(0, limit);
}
