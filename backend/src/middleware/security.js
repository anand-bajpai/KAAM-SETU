import mongoSanitize from "express-mongo-sanitize";
import hpp from "hpp";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * QUERY-INJECTION / HTTP PARAMETER POLLUTION — PHASE 10D-1
 * ============================================================
 *
 * This is DEFENSE IN DEPTH, not the primary protection. The primary
 * protection against Mongo operator injection in this codebase is
 * already structural: every controller destructures the specific
 * fields it expects off req.query/req.body (e.g.
 * `const { search, category } = req.query`) rather than ever passing
 * req.query/req.body straight into Model.find()/update() — see
 * PHASE_10A_SECURITY_AUDIT.md and SECURITY_MATRIX.md. A destructured
 * `category` can never smuggle in a `$where`/`$ne`/`$gt` operator
 * because only the plain string value is ever read out of it.
 *
 * mongoSanitize + hpp below catch the cases that structural
 * destructuring doesn't fully rule out on their own:
 *   - a field that IS a legitimate string is submitted as
 *     `{ "$ne": null }` or `{ "$gt": "" }` instead of a string —
 *     destructuring still pulls out an object in that case, and a
 *     downstream `filter[fieldPath] = value` (see e.g.
 *     utils/scope.js#cityScopeFilter callers) would otherwise pass
 *     that object straight to Mongo. mongoSanitize strips any key
 *     starting with `$` (or containing `.`) from req.body/req.query/
 *     req.params before any controller runs.
 *   - a query string like `?city=A&city=B` gets parsed by Express as
 *     an array, not a string; a controller expecting a single string
 *     (e.g. `req.query.city`) that isn't rejects/normalizes that
 *     silently is prevented by `hpp`, which keeps only the last value
 *     for any duplicated parameter by default.
 *
 * Mounted globally in server.js, AFTER the body parsers (so there is
 * a req.body/req.query to sanitize) and BEFORE any route/controller.
 * ============================================================
 */

/**
 * Strips any object key starting with "$" or containing "." from
 * req.body, req.query, and req.params. Logs (does not block/reject)
 * when it actually removes something, purely for visibility — a
 * legitimate client should never be sending Mongo operators, so this
 * firing is itself a signal worth having in the logs, but the request
 * is still allowed to continue with the offending key(s) removed
 * rather than hard-failing a possibly-legitimate request over a
 * defense-in-depth trip wire.
 *
 * PHASE 10D-2 cleanup: routed through the centralized logger, and
 * deliberately logs `method` + `path` (never `req.originalUrl`, which
 * includes the query string — exactly where a Mongo-operator injection
 * attempt is most likely to live) plus which top-level request part
 * was affected (`source`: "body"/"query"/"params"/"headers" — this is
 * all express-mongo-sanitize's onSanitize callback actually reports,
 * despite the parameter being named `key`; it is NOT the specific
 * offending field name) — never the value that was stripped, which is
 * the actual "suspicious payload" this log must never reproduce.
 */
export const sanitizeMongoQuery = mongoSanitize({
  replaceWith: "_",
  onSanitize: ({ req, key: source }) => {
    logger.warn("Sanitized a potential Mongo operator injection", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      source,
    });
  },
});

/**
 * HTTP Parameter Pollution guard. Keeps only the last value of any
 * duplicated query-string parameter (Express's own default array
 * behavior for repeated keys otherwise silently changes a
 * `req.query.foo` a controller expects to be a string into an array).
 *
 * `whitelist` covers query params this API deliberately accepts as
 * repeated/array values — currently none — so add here, not by
 * disabling hpp for a whole route, if a future endpoint needs one.
 */
export const preventParameterPollution = hpp({
  whitelist: [],
});

export default { sanitizeMongoQuery, preventParameterPollution };
