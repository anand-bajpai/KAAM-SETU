import rateLimit from "express-rate-limit";

/**
 * ============================================================
 * PHASE 13A NOTE — instance-local rate limiting
 * ============================================================
 * Every limiter in this file (and the global one in server.js) uses
 * express-rate-limit's default in-memory store — counts are kept in
 * the Node process's own memory, per-instance. That is correct and
 * sufficient for the current single-instance deployment (see
 * render.yaml — one Web Service, no horizontal scaling configured).
 *
 * If this app is ever deployed as MULTIPLE concurrent instances behind
 * a load balancer, these limits stop being global: a client could get
 * up to (limit × instance count) attempts by having requests land on
 * different instances. That would need a shared store — e.g.
 * express-rate-limit's `store` option pointed at Redis via
 * rate-limit-redis, built on the same ioredis client this phase adds
 * in src/config/redis.js — but per PHASE 13A spec section 16, that
 * migration is explicitly NOT done in this phase and is left for
 * later, once multi-instance deployment is actually happening.
 * ============================================================
 */

/**
 * ============================================================
 * AUTH RATE LIMITER — PHASE 10A
 * ============================================================
 *
 * The global limiter in server.js (300 req / 15 min) protects the API
 * as a whole but is far too loose to slow down a credential-stuffing
 * or registration-spam attempt against a single endpoint. Spec section
 * 29 explicitly calls out login/registration as needing their own,
 * tighter limit.
 *
 * Kept in its own middleware file (matching middleware/auth.js,
 * middleware/errorHandler.js) rather than inlined in server.js or
 * duplicated per-route, so there is exactly ONE place this policy is
 * defined — reused identically across every auth route that needs it.
 *
 * Deliberately generous enough not to lock out a real user who mistypes
 * their password a few times or a household sharing one IP/NAT, per
 * spec section 29's "do not apply an overly aggressive... limit that
 * breaks normal API usage." Two separate limiters below because
 * "success" means opposite things for the two routes they guard — see
 * each one's comment.
 * ============================================================
 */
/**
 * Config objects exported separately (not just the built middleware)
 * so they're independently testable/inspectable without relying on
 * express-rate-limit's internals (the built middleware function itself
 * doesn't expose its options) — see
 * middleware/__tests__/rateLimiters.unit.test.js.
 */
export const LOGIN_LIMITER_OPTIONS = {
  windowMs: 15 * 60 * 1000,
  max: 20, // 20 failed attempts / 15 min / IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts from this device. Please try again in a few minutes.",
  },
  // Login: brute-forcing a password is the threat, so only failed
  // attempts count — a legitimate user who logs in correctly many
  // times a day is never throttled.
  skipSuccessfulRequests: true,
};

export const REGISTER_LIMITER_OPTIONS = {
  windowMs: 60 * 60 * 1000,
  max: 10, // 10 new accounts / hour / IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many accounts created from this device. Please try again later.",
  },
  // Registration: a *successful* registration IS the abuse being
  // prevented here (mass fake-account creation), so unlike the login
  // limiter above, successful requests must still count — nothing is
  // skipped (no skipSuccessfulRequests here).
};

/**
 * ============================================================
 * OTP / PASSWORD-RESET LIMITERS — PHASE 10B
 * ============================================================
 *
 * Covers resend-verification and forgot-password (spec section 10:
 * "Resend OTP must be rate limited... maximum 3 requests in 10
 * minutes"). Both routes always return the same generic response
 * whether or not the account exists (spec section 24), so — like
 * registerLimiter above, and unlike loginLimiter — EVERY request
 * counts, not just "successful" ones; there is no meaningful
 * distinction between the two from the caller's point of view.
 * ============================================================
 */
export const OTP_REQUEST_LIMITER_OPTIONS = {
  windowMs: 10 * 60 * 1000,
  max: 3, // 3 requests / 10 min / IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again in a few minutes.",
  },
};

/**
 * Guards OTP/token *verification* endpoints (verify-email,
 * reset-password) as defense-in-depth alongside the DB-tracked
 * otpAttempts field (spec section 9) — that field limits guesses
 * against one specific OTP, this limiter caps total attempts per
 * IP regardless of how many different OTPs/tokens get requested.
 * Deliberately more generous than loginLimiter since a real user
 * legitimately retries a mistyped 6-digit code a few times.
 */
export const OTP_VERIFY_LIMITER_OPTIONS = {
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many attempts. Please try again in a few minutes.",
  },
};

export const loginLimiter = rateLimit(LOGIN_LIMITER_OPTIONS);
export const registerLimiter = rateLimit(REGISTER_LIMITER_OPTIONS);
export const otpRequestLimiter = rateLimit(OTP_REQUEST_LIMITER_OPTIONS);
export const otpVerifyLimiter = rateLimit(OTP_VERIFY_LIMITER_OPTIONS);

export default { loginLimiter, registerLimiter, otpRequestLimiter, otpVerifyLimiter };

/**
 * Silent-refresh limiter. Generous (a busy SPA refreshes every ~15 min per
 * tab) but bounded so a stolen/guessed cookie cannot be hammered.
 */
export const REFRESH_LIMITER_OPTIONS = {
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many session refresh attempts. Please try again later." },
};
export const refreshLimiter = rateLimit(REFRESH_LIMITER_OPTIONS);
