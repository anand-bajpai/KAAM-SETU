/**
 * ============================================================
 * SECURITY-CRITICAL ENV VALIDATION — PHASE 10A
 * ============================================================
 *
 * Same module convention as config/commission.js/config/razorpay.js —
 * a single source of truth other files read from, never
 * `process.env.X` scattered directly through the codebase.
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
 * Call `assertSecurityEnv()` once at boot, before the HTTP server
 * starts accepting connections (see server.js). The already-existing
 * per-request guard in controllers/auth.controller.js#generateToken
 * stays in place as defense-in-depth — this module's job is to catch
 * the misconfiguration BEFORE the process ever starts serving traffic,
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

export default assertSecurityEnv;
