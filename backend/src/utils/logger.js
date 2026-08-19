/**
 * ============================================================
 * STRUCTURED LOGGER — PHASE 10D-2
 * ============================================================
 *
 * The ONE centralized logger for this project. Every file that used
 * to call console.log/console.warn/console.error for a
 * technical/system-level event should import this instead.
 *
 * This is NOT a replacement for:
 *   - src/utils/auditLogger.js (business/security history — WHO did
 *     WHAT, persisted to MongoDB via the AuditLog model). See that
 *     file's own doc comment for the audit-vs-application-log split
 *     spelled out in detail (spec sections 10-11 of this phase).
 *   - startup/shutdown console.log calls in server.js that are
 *     already safe, human-oriented, and intentionally simple (spec
 *     section 27 — "do not blindly replace every console statement").
 *
 * OUTPUT SHAPE
 * ------------
 * Every log line is a flat object:
 *   { level, message, timestamp, ...fields }
 * e.g. { level: "info", message: "Request completed", timestamp,
 *        requestId, method, path, statusCode, durationMs }
 *
 * In production (NODE_ENV=production) this is written as a single-line
 * JSON string — the standard shape for stdout/stderr-based log
 * collection on Render/Railway/AWS/Docker (spec section 18: no
 * external logging platform is introduced here, just
 * stdout/stderr-friendly structured output those platforms can already
 * ingest).
 *
 * In development the same fields are written as a short, readable
 * single line — consistent with this project's existing
 * "[Tag] message" console convention (see server.js, db.js, etc.)
 * rather than a wall of JSON while developing locally.
 *
 * LEVELS
 * ------
 * debug < info < warn < error. LOG_LEVEL (env) sets the minimum level
 * that is actually written; default "info" (debug is dev-only noise by
 * default, matches "debug: development/debugging details" in the
 * spec). warn/error always go to stderr; debug/info to stdout — the
 * standard convention orchestrators/log collectors expect.
 *
 * SAFETY
 * ------
 * 1. Logging must NEVER crash the request it's attached to (spec
 *    section 24) — every write is wrapped in try/catch and falls back
 *    to nothing rather than throwing or recursing into more logging.
 * 2. Every field object is passed through `redact()` before being
 *    written, which strips well-known sensitive key names
 *    (password, token, otp, secret, authorization, cookie, etc. — see
 *    SENSITIVE_KEY_PATTERN below) no matter which call site passed
 *    them in. This is defense-in-depth: call sites are still expected
 *    to never pass sensitive data in the first place (spec section
 *    22); this is the safety net for a mistake.
 * ============================================================
 */

const LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });

const isProduction = () => process.env.NODE_ENV === "production";

function configuredLevel() {
  const raw = (process.env.LOG_LEVEL || "info").toLowerCase();
  return Object.prototype.hasOwnProperty.call(LEVELS, raw) ? raw : "info";
}

/**
 * Key names that must never appear in a log line, regardless of which
 * call site produced them. Matched case-insensitively against object
 * keys, including nested objects (bounded depth to avoid pathological
 * input). Intentionally broad/generic ("token" matches
 * accessToken/refreshToken/resetToken/verificationToken, etc.) — spec
 * section 22's list, generalized to substring matches.
 */
const SENSITIVE_KEY_PATTERN =
  /password|passwd|otp|token|secret|authorization|cookie|jwt|cvv|card(number)?|mongo_?uri|signature|api[-_]?key|apikey|refresh|access[-_]?key/i;

const MAX_REDACT_DEPTH = 4;

/**
 * Deep-ish redaction of an arbitrary metadata object before it's
 * logged. Never throws — any error just results in an "[unloggable]"
 * placeholder rather than blocking the log (or the request) entirely.
 */
function redact(value, depth = 0) {
  try {
    if (value === null || value === undefined) return value;

    if (value instanceof Error) {
      // Only ever surface name/message. Stack traces can incidentally
      // contain interpolated secrets (e.g. a DB error string built from
      // a connection URI) — never forwarded, even in development (spec
      // section 8: "Stack traces containing secrets" is a hard no in
      // ANY env; dev-only stack traces are opt-in and handled by
      // call sites that explicitly want err.stack, not by this helper).
      return { name: value.name, message: value.message };
    }

    if (Array.isArray(value)) {
      if (depth >= MAX_REDACT_DEPTH) return "[Array]";
      return value.map((item) => redact(item, depth + 1));
    }

    if (typeof value === "object") {
      if (depth >= MAX_REDACT_DEPTH) return "[Object]";
      const out = {};
      for (const [key, val] of Object.entries(value)) {
        out[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redact(val, depth + 1);
      }
      return out;
    }

    return value;
  } catch {
    return "[unloggable]";
  }
}

function shouldLog(level) {
  return LEVELS[level] >= LEVELS[configuredLevel()];
}

function formatDev(level, message, fields) {
  const ts = new Date().toISOString();
  const extras = Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`)
    .join(" ");
  return `${ts} [${level.toUpperCase()}] ${message}${extras ? " " + extras : ""}`;
}

function write(level, message, fields) {
  if (!shouldLog(level)) return;

  try {
    const safeFields = redact(fields || {});
    const sink = level === "error" || level === "warn" ? console.error : console.log;

    if (isProduction()) {
      sink(
        JSON.stringify({
          level,
          message,
          timestamp: new Date().toISOString(),
          ...safeFields,
        })
      );
    } else {
      sink(formatDev(level, message, safeFields));
    }
  } catch {
    // Logging must never crash the caller (spec section 24). Deliberately
    // swallowed with no further logging attempt, to avoid any risk of a
    // recursive failure loop.
  }
}

export const logger = {
  debug: (message, fields) => write("debug", message, fields),
  info: (message, fields) => write("info", message, fields),
  warn: (message, fields) => write("warn", message, fields),
  error: (message, fields) => write("error", message, fields),
};

/** Exposed for tests / advanced call sites that need to sanitize a
 * one-off object outside of a logger.* call (e.g. before including it
 * in an audit metadata blob). */
export { redact };

export default logger;
