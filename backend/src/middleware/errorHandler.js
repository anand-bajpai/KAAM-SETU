import logger from "../utils/logger.js";
import { getRequestDurationMs } from "./requestId.js";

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
  // PHASE 10D-2 — every response this handler sends now carries the
  // same requestId the requestId middleware attached to the request
  // (and already returned via the X-Request-ID response header), so a
  // client-reported error is always traceable back to one server-side
  // request/log line (spec section 9). `req` may not have a
  // requestId in unit tests that construct a bare `{}` — that's fine,
  // it just serializes as undefined rather than breaking anything.
  const requestId = req?.requestId;

  // A malformed Mongo ObjectId (e.g. a bad :id in a URL) throws a Mongoose
  // CastError. That's a client mistake, not a server failure — surface it
  // as 400 instead of the default 500 fallback below.
  if (err.name === "CastError" && err.kind === "ObjectId") {
    return res.status(400).json({
      success: false,
      message: `Invalid id: ${err.value}`,
      requestId,
    });
  }

  // JWT errors (jsonwebtoken throws these from jwt.verify()). The
  // `protect` middleware (middleware/auth.js) already catches these
  // itself and returns a generic 401 without ever calling next(err),
  // so in normal operation this branch should never actually fire —
  // this is defense-in-depth for any future call site that verifies
  // a token directly (e.g. the Socket.IO auth middleware, or a
  // route added later) and forwards the raw error instead of
  // catching it locally. Message/name/expiredAt on these errors is
  // safe to log server-side but never signals to the client which of
  // "missing" / "malformed" / "expired" / "wrong secret" applied —
  // that distinction is exactly the kind of oracle a token-forging
  // attacker would want, per spec section 5 ("do not leak whether a
  // token was partially valid").
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError" || err.name === "NotBeforeError") {
    return res.status(401).json({
      success: false,
      message: "Not authorized — invalid or expired token",
      requestId,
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
    return res.status(400).json({ success: false, message, requestId });
  }

  // MongoDB duplicate-key error (E11000). The raw driver message
  // includes the collection name, full index name, and key value
  // (e.g. `E11000 duplicate key error collection: kaamsetu.users
  // index: email_1 dup key: { email: "x@x.com" }`) — that's internal
  // schema/DB detail, not something a client needs. This fires for
  // any model (User, Booking, Service, Category, Payment, Commission,
  // Settlement, ...), not just accounts, so the message must stay
  // resource-agnostic — report only which field collided, never the
  // collection/index name or the offending value.
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "value";
    return res.status(409).json({
      success: false,
      message: `A record with this ${field} already exists`,
      requestId,
    });
  }

  const statusCode = err.statusCode || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500);
  const isProduction = process.env.NODE_ENV === "production";

  // Anything below 500 was thrown deliberately by application code with
  // a message meant to be shown to the client (e.g. "Missing required
  // permission: 'view_dashboard'") — always safe. A genuine 500 is an
  // unexpected/unhandled failure, which in production could be a raw
  // driver/library error message never meant for a client to see.
  const isOperational = statusCode < 500;

  // PHASE 10D-2 — every error reaching this point (operational or not)
  // is logged through the centralized structured logger, correlated by
  // requestId, so it can be found from either the response the client
  // saw (which now also carries requestId) or the server-side log
  // stream (spec section 8). This replaces the previous bare
  // console.error(...) call with structured, level-appropriate
  // logging. A 5xx logs at "error"; a deliberate 4xx logs at "warn" (still worth
  // seeing in aggregate — e.g. a spike in 403s — without treating it
  // as an application failure). logger.js's own redact() is
  // defense-in-depth here too, in case `err` somehow carries a
  // sensitive field on it.
  const durationMs = getRequestDurationMs(req);
  const logFields = {
    requestId,
    method: req?.method,
    path: req?.path,
    statusCode,
    durationMs: durationMs === null ? undefined : Math.round(durationMs * 100) / 100,
    error: err.name || "Error",
  };

  if (statusCode >= 500) {
    // Stack trace only ever attached in non-production, and only to the
    // LOG (never the HTTP response body below) — spec section 8: no
    // stack traces containing secrets in production logs.
    logger.error("Request failed", {
      ...logFields,
      message: err.message,
      stack: isProduction ? undefined : err.stack,
    });
  } else {
    logger.warn("Request failed", logFields);
  }

  const message = isOperational || !isProduction ? err.message || "Internal Server Error" : "Internal server error";

  res.status(statusCode).json({
    success: false,
    message,
    requestId,
    stack: isProduction ? undefined : err.stack,
  });
}
