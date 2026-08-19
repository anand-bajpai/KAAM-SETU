/**
 * ============================================================
 * SECURITY-CRITICAL ENV VALIDATION — PHASE 10A / PHASE 10E-2
 * ============================================================
 *
 * Same module convention as config/commission.js/config/razorpay.js —
 * a single source of truth other files read from, never
 * `process.env.X` scattered directly through the codebase. This is
 * also the ONE place startup-blocking env validation lives — no
 * second/competing validation system is introduced elsewhere (e.g.
 * config/db.js does NOT independently decide to exit the process;
 * see assertDatabaseEnv() below and its call site in server.js).
 *
 * UNLIKE config/commission.js, this module does NOT fall back to a
 * default when JWT_SECRET is missing/weak. Spec section 3 is explicit:
 * "If JWT_SECRET is missing in production: application should fail
 * safely. Do not silently use a default secret." A silently-defaulted
 * JWT secret is the single worst possible outcome here — every token
 * issued (and every token an attacker could forge) becomes trivially
 * valid — so this fails LOUD and HARD instead of quietly patching over
 * a missing secret the way the commission-rate default does.
 *
 * Call `assertSecurityEnv()`/`assertDatabaseEnv()` once each at boot,
 * before the HTTP server starts accepting connections (see
 * server.js). The already-existing per-request guard in
 * controllers/auth.controller.js#generateToken stays in place as
 * defense-in-depth — this module's job is to catch the
 * misconfiguration BEFORE the process ever starts serving traffic,
 * rather than only on the first login/register call.
 * ============================================================
 */

const MIN_JWT_SECRET_LENGTH = 32; // ~256 bits, a reasonable floor for an HMAC signing secret

export function assertSecurityEnv() {
  const isProduction = process.env.NODE_ENV === "production";
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    const message =
      "[Security] JWT_SECRET is not set. Authentication cannot function without it — refusing to start.";
    if (isProduction) {
      console.error(message);
      process.exit(1);
    } else {
      // Local/dev convenience, same tone as config/db.js's MONGO_URI
      // warning — every request through `protect`/generateToken will
      // still fail closed (401/500) until this is set, nothing here
      // makes auth insecurely permissive.
      console.warn(`${message} Set it in backend/.env before testing any authenticated route.`);
    }
    return;
  }

  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    const message = `[Security] JWT_SECRET is only ${secret.length} characters — use at least ${MIN_JWT_SECRET_LENGTH} random characters.`;
    if (isProduction) {
      console.error(message);
      process.exit(1);
    } else {
      console.warn(message);
    }
  }

  // Common placeholder values people forget to replace from .env.example —
  // worth a hard stop in production specifically because it's the exact
  // "silently used a default secret" failure mode spec section 3 warns
  // against, just checked-in rather than code-level.
  const knownPlaceholders = ["secret", "changeme", "replace_with_a_long_random_secret", "your_jwt_secret"];
  if (isProduction && knownPlaceholders.includes(secret.toLowerCase())) {
    console.error("[Security] JWT_SECRET is set to a known placeholder value — refusing to start.");
    process.exit(1);
  }
}

/**
 * ============================================================
 * assertDatabaseEnv — PHASE 10E-2
 * ============================================================
 *
 * MONGO_URI is optional in development (see config/db.js#connectDB,
 * which logs a warning and boots without a database connection when
 * it's unset — deliberately preserved, existing, tested behavior that
 * lets local dev/CI run without a real Mongo instance). That fallback
 * is NOT acceptable in production: an API silently running with no
 * database is far worse than an API that never started, since every
 * request would then fail unpredictably deep inside a controller
 * instead of at boot.
 *
 * Mirrors assertSecurityEnv()'s exact shape/convention: fails LOUD
 * and HARD (console.error + process.exit(1)) in production, warns
 * and continues in development — and, same as that function, NEVER
 * includes the URI itself (or any credential that might be embedded
 * in it) in the message it prints, since the whole point is not to
 * leak that value into logs/terminal output.
 * ============================================================
 */
export function assertDatabaseEnv() {
  const isProduction = process.env.NODE_ENV === "production";
  const uri = process.env.MONGO_URI;

  if (!uri) {
    if (isProduction) {
      console.error("[Database] MONGO_URI is required in production. Refusing to start.");
      process.exit(1);
    }
    // Local/dev/test convenience — config/db.js#connectDB() logs this
    // exact situation again (via the centralized logger, once actually
    // called) and boots without a database connection. Nothing further
    // to do here; this function's only job in this branch is to NOT
    // exit the process.
  }
}

export default assertSecurityEnv;
