/**
 * Catches unmatched routes and forwards a 404 to the error handler.
 */
export function notFound(req, res, next) {
  const error = new Error(`Route not found — ${req.originalUrl}`);
  res.status(404);
  next(error);
}

/**
 * Centralized error handler. Keep all thrown/next(error) calls
 * flowing through this so API error shape stays consistent.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // A malformed Mongo ObjectId (e.g. a bad :id in a URL) throws a Mongoose
  // CastError. That's a client mistake, not a server failure — surface it
  // as 400 instead of the default 500 fallback below.
  if (err.name === "CastError" && err.kind === "ObjectId") {
    return res.status(400).json({
      success: false,
      message: `Invalid id: ${err.value}`,
    });
  }

  const statusCode = res.statusCode && res.statusCode !== 200 ? res.statusCode : 500;

  res.status(statusCode).json({
    success: false,
    message: err.message || "Internal Server Error",
    stack: process.env.NODE_ENV === "production" ? undefined : err.stack,
  });
}
