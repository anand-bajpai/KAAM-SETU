import logger from "../utils/logger.js";
import { getRequestDurationMs } from "./requestId.js";

/**
 * ============================================================
 * REQUEST / RESPONSE LOGGING — PHASE 10D-2
 * ============================================================
 *
 * Replaces morgan as the request-completion log (see server.js).
 * morgan can't emit structured fields (requestId, durationMs as a
 * number, slow-request escalation to `warn`) without a custom format
 * function that would essentially reimplement this file, so this
 * project now logs requests directly through the centralized logger
 * instead of running two separate request-logging systems side by
 * side (spec section 27: "avoid duplicate loggers").
 *
 * Logs exactly once per request, on the `finish` event (fires once
 * the full response has been sent — including for responses written
 * by the error handler, so a request that ends in an error is still
 * logged here as a completed request; errorHandler.js separately logs
 * the error itself with more detail, per spec section 8).
 *
 * FIELDS LOGGED: timestamp (added by logger), requestId, method,
 * path, statusCode, durationMs, ip. Deliberately excludes:
 *   - request/response BODY (spec sections 5-6, 25) — every endpoint,
 *     not just the explicitly-called-out sensitive ones
 *     (/login, /otp, /password-reset, /payment, /webhook, ...),
 *     since "never log the body" is simpler and strictly safer than
 *     trying to enumerate every endpoint that might carry secrets.
 *   - query string — `req.path` is used instead of `req.originalUrl`
 *     so a stray token/secret passed as a query parameter can never
 *     end up in a log line.
 *   - Authorization/cookie headers — never read here.
 *
 * SLOW REQUESTS: logged at `warn` instead of `info` when durationMs
 * exceeds SLOW_REQUEST_MS (env, default 1000) — spec section 7.
 *
 * LOG_REQUESTS=false disables this middleware's output entirely
 * (still runs, just returns early) — an escape hatch for local dev
 * noise; defaults to enabled.
 * ============================================================
 */

function slowThresholdMs() {
  const parsed = parseInt(process.env.SLOW_REQUEST_MS, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1000;
}

function requestsEnabled() {
  return process.env.LOG_REQUESTS !== "false";
}

export function requestLogger(req, res, next) {
  res.on("finish", () => {
    if (!requestsEnabled()) return;

    const durationMs = getRequestDurationMs(req);
    const threshold = slowThresholdMs();
    const fields = {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: durationMs === null ? undefined : Math.round(durationMs * 100) / 100,
      ip: req.ip,
    };

    if (durationMs !== null && durationMs > threshold) {
      logger.warn("Slow request", fields);
      return;
    }

    logger.info("Request completed", fields);
  });

  next();
}

export default requestLogger;
