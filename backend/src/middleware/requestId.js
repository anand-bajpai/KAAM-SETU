import { randomUUID } from "node:crypto";

/**
 * ============================================================
 * REQUEST ID / CORRELATION ID — PHASE 10D-2
 * ============================================================
 *
 * Assigns every incoming request a unique, opaque `requestId` used to
 * correlate its request log, any error log, and the client-visible
 * `X-Request-ID` response header — so a user (or support engineer)
 * reporting "my request failed" can hand back one value that maps to
 * exactly one server-side request.
 *
 * Never derived from anything identifying the caller — spec section 4
 * ("Do not use user IDs as request IDs"). It is assigned before
 * authentication even runs, so it exists for anonymous/failed-login
 * requests too.
 *
 * CLIENT-SUPPLIED IDS
 * --------------------
 * If the client already sends an `X-Request-ID` (e.g. a mobile app or
 * gateway that generates one upstream), it's reused as-is so a single
 * request can be traced across multiple hops with one id — but ONLY
 * if it looks like a safe opaque token: bounded length, restricted
 * character set. This is defense-in-depth against log injection
 * (newlines/control characters in a header value ending up inside a
 * structured/JSON log line) and against an oversized header bloating
 * every log line for the life of the request. Anything that doesn't
 * pass generates a fresh server-side id instead of being trusted.
 *
 * Mounted as early as possible in server.js — before body parsing —
 * so it's available for literally every request, including ones that
 * fail before ever reaching a route (e.g. a JSON parse error).
 *
 * This middleware also stamps `req._startAt` (high-resolution
 * timestamp) since it is the earliest point in the pipeline — the
 * natural place to start the clock used for request duration /
 * slow-request detection (see requestLogger.js) and for the duration
 * reported alongside errors (see errorHandler.js), without adding a
 * third middleware just to start a timer.
 * ============================================================
 */

const SAFE_CLIENT_ID_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;

function isSafeClientId(value) {
  return typeof value === "string" && SAFE_CLIENT_ID_PATTERN.test(value);
}

export function requestId(req, res, next) {
  req._startAt = process.hrtime.bigint();

  const incoming = req.headers["x-request-id"];
  req.requestId = isSafeClientId(incoming) ? incoming : randomUUID();

  res.setHeader("X-Request-ID", req.requestId);

  next();
}

/**
 * Milliseconds elapsed since requestId() stamped req._startAt.
 * Returns null if requestId() never ran for this request (e.g. a
 * hand-built test req) so callers can omit durationMs rather than
 * report a bogus value.
 */
export function getRequestDurationMs(req) {
  if (!req || typeof req._startAt !== "bigint") return null;
  const elapsedNs = process.hrtime.bigint() - req._startAt;
  return Number(elapsedNs) / 1_000_000;
}

export default requestId;
