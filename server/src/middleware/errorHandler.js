/**
 * 404 Not Found Middleware
 */
export function notFound(req, res, next) {
  const error = new Error('Resource not found');
  res.status(404);
  next(error);
}

/**
 * Centralized Error Handler Middleware
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }

  const statusCode = Number.isInteger(err.statusCode)
    ? err.statusCode
    : Number.isInteger(err.status)
      ? err.status
      : res.statusCode === 200
        ? 500
        : res.statusCode;
  const isDatabaseUnavailable = statusCode === 503 && err.message === 'Database is unavailable';
  const message = statusCode >= 500 && !isDatabaseUnavailable
    ? 'An unexpected server error occurred.'
    : err.message || 'Request failed.';

  res.status(statusCode).json({
    success: false,
    message,
  });
}
