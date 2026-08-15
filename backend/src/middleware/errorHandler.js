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
 *
 * PHASE 10A hardening (spec section 20): security-sensitive endpoints
 * must not leak MongoDB internals (collection/index names, raw driver
 * error text) or a raw stack trace to the client. This handler now
 * recognizes the specific Mongo/Mongoose error shapes already thrown
 * throughout the codebase and translates them into safe, generic
 * messages; anything else that reaches here as a genuine 500 gets a
 * fixed generic message in production instead of `err.message`
 * verbatim — 4xx errors (thrown intentionally by services/controllers
 * with a curated message, e.g. ServiceError/DashboardError) are
 * unaffected and still show their own message exactly as before.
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

  // Mongoose schema validation errors (User.create(), etc.) — the
  // per-field messages are authored in the schema itself (e.g. "Name
  // must contain at least 2 characters"), so they're already safe to
  // return as-is; just flatten them into one string instead of
  // exposing the raw Mongoose ValidationError object shape.
  if (err.name === "ValidationError" && err.errors) {
    const message = Object.values(err.errors)
      .map((fieldError) => fieldError.message)
      .join(", ");
    return res.status(400).json({ success: false, message });
  }

  // MongoDB duplicate-key error (E11000). The raw driver message
  // includes the collection name, full index name, and key value
  // (e.g. `E11000 duplicate key error collection: kaamsetu.users
  // index: email_1 dup key: { email: "x@x.com" }`) — that's internal
  // schema/DB detail, not something a client needs. Report only which
  // field collided.
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "value";
    return res.status(409).json({ success: false, message: `An account with this ${field} already exists` });
  }

  const statusCode = err.statusCode || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500);
  const isProduction = process.env.NODE_ENV === "production";

  // Anything below 500 was thrown deliberately by application code with
  // a message meant to be shown to the client (e.g. "Missing required
  // permission: 'view_dashboard'") — always safe. A genuine 500 is an
  // unexpected/unhandled failure, which in production could be a raw
  // driver/library error message never meant for a client to see.
  const isOperational = statusCode < 500;

  if (statusCode >= 500) {
    // Full detail always goes to the server log, regardless of env —
    // only the HTTP response is sanitized.
    console.error("[UnhandledError]", err);
  }

  const message = isOperational || !isProduction ? err.message || "Internal Server Error" : "Internal server error";

  res.status(statusCode).json({
    success: false,
    message,
    stack: isProduction ? undefined : err.stack,
  });
}
