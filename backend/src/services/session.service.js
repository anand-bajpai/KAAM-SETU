import crypto from "crypto";
import RefreshToken from "../models/RefreshToken.js";
import User from "../models/User.js";
import { generateRawToken, hashSecret } from "../utils/tokens.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * SESSION SERVICE — refresh-token rotation
 * ============================================================
 * Access token: short-lived JWT, kept in memory by the client.
 * Refresh token: opaque random string, httpOnly cookie, hashed at rest,
 * rotated on every use, family-revoked on reuse.
 * ============================================================
 */

export const REFRESH_COOKIE_NAME = "kaamsetu_rt";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";
const REUSE_GRACE_MS = 10 * 1000; // two tabs refreshing at once must not look like theft

export class SessionError extends Error {
  constructor(message, statusCode = 401, code = "REFRESH_INVALID") {
    super(message);
    this.name = "SessionError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function refreshTtlMs() {
  const days = Number(process.env.REFRESH_TOKEN_DAYS);
  return (Number.isFinite(days) && days > 0 ? days : 30) * 24 * 60 * 60 * 1000;
}

export function refreshCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  const configured = (process.env.REFRESH_COOKIE_SAMESITE || "").toLowerCase();
  // Frontend (Vercel) and API (Render) are on different sites in production,
  // so the cookie must be SameSite=None; Secure. Set REFRESH_COOKIE_SAMESITE=lax
  // if both are served from the same site.
  const sameSite = ["lax", "strict", "none"].includes(configured) ? configured : isProd ? "none" : "lax";
  return {
    httpOnly: true,
    secure: isProd || sameSite === "none",
    sameSite,
    path: REFRESH_COOKIE_PATH,
    maxAge: refreshTtlMs(),
  };
}

function clientMeta(req) {
  return { createdByIp: req?.ip || null, userAgent: (req?.headers?.["user-agent"] || "").slice(0, 300) || undefined };
}

async function createToken(userId, family, req) {
  const raw = generateRawToken(48);
  const tokenHash = hashSecret(raw);
  await RefreshToken.create({
    user: userId,
    tokenHash,
    family,
    expiresAt: new Date(Date.now() + refreshTtlMs()),
    ...clientMeta(req),
  });
  return { raw, tokenHash };
}

/** Start a new session (login/register): new family, returns the raw token. */
export async function startSession(user, req) {
  const { raw } = await createToken(user._id, crypto.randomUUID(), req);
  return raw;
}

/**
 * Exchange a refresh token for a new one. Returns { user, refreshToken }.
 * Throws SessionError on any invalid/expired/reused/inactive-user case.
 */
export async function rotateSession(rawToken, req) {
  if (!rawToken || typeof rawToken !== "string" || rawToken.length > 512) {
    throw new SessionError("Session expired. Please log in again.");
  }
  const tokenHash = hashSecret(rawToken);
  const record = await RefreshToken.findOne({ tokenHash });
  if (!record) throw new SessionError("Session expired. Please log in again.");

  if (record.revokedAt) {
    const withinGrace = Date.now() - record.revokedAt.getTime() < REUSE_GRACE_MS && record.replacedByHash;
    if (withinGrace) {
      throw new SessionError("Session refresh already in progress. Please retry.", 409, "REFRESH_IN_PROGRESS");
    }
    await RefreshToken.updateMany({ family: record.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
    logger.warn("Refresh token reuse detected — session family revoked", { userId: String(record.user) });
    throw new SessionError("Session expired. Please log in again.");
  }

  if (record.expiresAt <= new Date()) throw new SessionError("Session expired. Please log in again.");

  const user = await User.findById(record.user);
  if (!user || !user.isActive) {
    await RefreshToken.updateMany({ family: record.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
    throw new SessionError("Session expired. Please log in again.");
  }

  const next = await createToken(user._id, record.family, req);
  // Atomic: only one concurrent request can win the revoke.
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByHash: next.tokenHash } }
  );
  if (!claimed) {
    await RefreshToken.deleteOne({ tokenHash: next.tokenHash });
    throw new SessionError("Session refresh already in progress. Please retry.", 409, "REFRESH_IN_PROGRESS");
  }
  return { user, refreshToken: next.raw };
}

/** Revoke the session that owns this raw token (logout). Never throws on unknown tokens. */
export async function revokeSession(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return;
  const record = await RefreshToken.findOne({ tokenHash: hashSecret(rawToken) });
  if (record) await RefreshToken.updateMany({ family: record.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/** Revoke every session for a user (password change/reset, logout-all). */
export async function revokeAllSessions(userId) {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export default { startSession, rotateSession, revokeSession, revokeAllSessions, refreshCookieOptions, SessionError };
