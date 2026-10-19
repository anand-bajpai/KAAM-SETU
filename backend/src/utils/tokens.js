import crypto from "crypto";

/**
 * ============================================================
 * SECURE TOKEN / OTP UTILITIES — PHASE 10B
 * ============================================================
 *
 * Single source of truth for how email-verification OTPs and
 * password-reset tokens are generated, hashed, and compared. Reused
 * by both flows in src/controllers/auth.controller.js so there is
 * exactly one implementation of "generate a secret, only ever store
 * its hash" — the same convention config/env.js and utils/money.js
 * already follow for other security/consistency-critical logic.
 *
 * IMPORTANT:
 * - Never store the raw token or raw OTP. Only sha256(raw) is
 *   persisted (see models/User.js — *Hash fields).
 * - crypto.randomBytes/crypto.randomInt are used throughout —
 *   NEVER Math.random(), which is not cryptographically secure.
 * ============================================================
 */

/**
 * Generates a cryptographically secure random token, returned as a
 * hex string. Used for the password-reset link — sent to the user
 * ONLY via email, never echoed back in an API response.
 */
export function generateRawToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString("hex");
}

/**
 * Generates a secure numeric OTP of `digits` length (default 6).
 * Uses crypto.randomInt (rejection-sampled, uniformly distributed),
 * not Math.random(). Leading zeros are preserved (e.g. "004321").
 */
export function generateOtp(digits = 6) {
  const min = 0;
  const max = 10 ** digits; // exclusive upper bound for crypto.randomInt
  const value = crypto.randomInt(min, max);
  return String(value).padStart(digits, "0");
}

/**
 * One-way hash for anything we compare later (OTP or reset token).
 * SHA-256 is sufficient here — unlike password hashing, these are
 * short-lived, single-use, high-entropy (token) or attempt-limited
 * (OTP) secrets, not long-lived low-entropy user passwords, so a slow
 * KDF like bcrypt isn't required and would only add latency.
 */
export function hashSecret(rawValue) {
  return crypto.createHash("sha256").update(String(rawValue)).digest("hex");
}

/**
 * Constant-time comparison between a freshly-hashed candidate and the
 * stored hash, to avoid leaking timing information about how much of
 * the hash matched.
 */
export function safeCompareHash(candidateRaw, storedHash) {
  if (!candidateRaw || !storedHash) return false;

  const candidateHash = hashSecret(candidateRaw);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");

  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Returns a Date `minutes` from now — used for otpExpires /
 * passwordResetExpires / emailVerificationExpires.
 */
export function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000);
}

export default {
  generateRawToken,
  generateOtp,
  hashSecret,
  safeCompareHash,
  minutesFromNow,
};

/**
 * Access-token revocation (Phase 3). A token is revoked when it was issued before the
 * account's `tokensValidAfter` cutoff, which is set by password change, password reset,
 * Google re-linking, and logout-all. New tokens carry `iatMs` (milliseconds), so a token
 * issued just after a revocation is never revoked by the same cutoff. Older tokens without
 * `iatMs` fall back to the whole-second `iat`. A token with neither claim is treated as
 * revoked once a cutoff exists (fail closed).
 */
export function isAccessTokenRevoked(decoded, user) {
  if (!user || !user.tokensValidAfter) return false;
  const cutoffMs = new Date(user.tokensValidAfter).getTime();
  let issuedMs = 0;
  if (typeof decoded?.iatMs === "number") issuedMs = decoded.iatMs;
  else if (typeof decoded?.iat === "number") issuedMs = decoded.iat * 1000;
  return issuedMs < cutoffMs;
}

