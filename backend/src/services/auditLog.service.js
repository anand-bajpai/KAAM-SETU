import mongoose from "mongoose";
import AuditLog, { AUDIT_ACTOR_ROLES } from "../models/AuditLog.js";

/**
 * ============================================================
 * AUDIT LOG SERVICE — PHASE 10C-1
 * ============================================================
 *
 * The ONLY place an AuditLog document is ever created. Every call
 * site in this codebase reaches this file through the request-aware
 * wrapper (utils/auditLogger.js#logAuditAction /
 * utils/auditLogger.js#logSystemAction) rather than calling
 * createAuditLog() directly — those wrappers derive actor/actorRole/
 * ipAddress/userAgent from `req` (never from req.body) and swallow
 * failures so a logging problem can never break the business
 * operation it's attached to (spec section 28). This file itself
 * stays a pure, DB-facing service with no knowledge of `req`/`res`,
 * same split as every other services/*.service.js in this codebase.
 * ============================================================
 */

// ============================================================
// METADATA SANITIZATION (spec sections 7-8)
// ============================================================
//
// NEVER trust metadata as pre-sanitized, no matter which call site
// built it. Every key is checked, recursively, before anything is
// persisted. Matching is substring-based on a normalized (lowercased,
// separator-stripped) key name so obvious variants are all caught —
// "otpHash", "otp_hash", "OTP-HASH" and "reset_token"/"resetToken"/
// "passwordResetTokenHash" are all blocked by the same short list of
// fragments below, without needing to enumerate every literal key
// name the codebase (or a caller) might use.
// ============================================================

const SENSITIVE_KEY_FRAGMENTS = [
  "password",
  "passwordhash",
  "otp",
  "verificationtoken",
  "resettoken",
  "token", // catches accessToken/refreshToken/verificationToken/resetToken/jwt-in-a-field-named-token
  "jwt",
  "secret", // catches secret/apiSecret/razorpaySecret/cloudinarySecret/paymentSecret
  "apikey",
  "authorization",
  "cookie",
  "signature", // gateway/webhook signatures
  "cvv",
  "cardnumber",
  "pin",
];

// Recursion guard — metadata is meant to be a small, flat-ish
// "before/after" style object (spec section 8 examples). A depth cap
// stops a pathological/accidental deep object from ever reaching the
// database, rather than trusting every caller to keep it shallow.
const MAX_SANITIZE_DEPTH = 6;
const REDACTED = "[REDACTED]";
const TRUNCATED = "[Truncated: exceeded max metadata depth]";

function isSensitiveKey(key) {
  const normalized = String(key).toLowerCase().replace(/[_\-\s]/g, "");
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) => normalized.includes(fragment));
}

/**
 * Recursively strips sensitive keys from a value bound for
 * AuditLog.metadata. Exported so callers/tests can sanity-check a
 * payload before logging, though createAuditLog() below always runs
 * this itself regardless — a caller can never opt out of
 * sanitization by pre-sanitizing and hoping it's trusted as-is.
 *
 * IMPORTANT: this deliberately does NOT accept req.body or
 * req.headers wholesale (spec section 7) — callers must always build
 * a small, explicit metadata object themselves (e.g.
 * { previousStatus, newStatus }), which this function then further
 * guards.
 */
export function sanitizeMetadata(value, depth = 0) {
  if (value === null || value === undefined) return value;

  if (depth > MAX_SANITIZE_DEPTH) return TRUNCATED;

  // Leave DB-native scalar-ish types alone — they are not objects to
  // recurse into and never carry sensitive nested data.
  if (value instanceof Date) return value;
  if (value instanceof mongoose.Types.ObjectId) return value;

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item, depth + 1));
  }

  if (typeof value === "object") {
    const sanitized = {};
    for (const [key, val] of Object.entries(value)) {
      if (isSensitiveKey(key)) {
        sanitized[key] = REDACTED;
        continue;
      }
      sanitized[key] = sanitizeMetadata(val, depth + 1);
    }
    return sanitized;
  }

  // string / number / boolean
  return value;
}

/**
 * ------------------------------------------------------------
 * createAuditLog
 * ------------------------------------------------------------
 * Validates the required fields, sanitizes `metadata`, and persists
 * one AuditLog document. Throws on failure (invalid input, DB error)
 * — it is the CALLER's job (utils/auditLogger.js) to decide how to
 * handle that without breaking the surrounding business operation.
 * This function itself never swallows an error, so a genuine bug in
 * how a caller builds its payload is never silently lost.
 *
 * @param {object} params
 * @param {string|mongoose.Types.ObjectId|null} [params.actor] - acting User's _id, or null only when actorRole is "system"
 * @param {string} params.actorRole - one of AUDIT_ACTOR_ROLES
 * @param {string} params.action - one of constants/auditActions.js#AUDIT_ACTIONS
 * @param {string} params.resourceType - e.g. "User" | "Booking" | "Payment" | ...
 * @param {string|mongoose.Types.ObjectId|null} [params.resourceId]
 * @param {string} [params.description]
 * @param {object} [params.metadata] - small, explicit, safe key/value context — never req.body/req.headers
 * @param {string|null} [params.ipAddress]
 * @param {string|null} [params.userAgent]
 * @returns {Promise<import("mongoose").Document>}
 */
export async function createAuditLog({
  actor = null,
  actorRole,
  action,
  resourceType,
  resourceId = null,
  description = "",
  metadata = {},
  ipAddress = null,
  userAgent = null,
} = {}) {
  if (!actorRole || !AUDIT_ACTOR_ROLES.includes(actorRole)) {
    throw new Error(`createAuditLog: actorRole must be one of ${AUDIT_ACTOR_ROLES.join(", ")} (got '${actorRole}')`);
  }

  if (!action || !String(action).trim()) {
    throw new Error("createAuditLog: action is required");
  }

  if (!resourceType || !String(resourceType).trim()) {
    throw new Error("createAuditLog: resourceType is required");
  }

  // "Do NOT create fake user IDs" (spec section 6) — a non-system
  // actorRole must always carry a real actor id. The model-level
  // validator enforces this too (defense-in-depth), but failing fast
  // here with a clearer message avoids a confusing ValidationError
  // bubbling up from deep inside Mongoose.
  if (!actor && actorRole !== "system") {
    throw new Error(`createAuditLog: actor is required when actorRole is '${actorRole}'`);
  }

  const safeMetadata = sanitizeMetadata(metadata || {});

  return AuditLog.create({
    actor: actor || null,
    actorRole,
    action,
    resourceType,
    resourceId: resourceId || null,
    description: description ? String(description).trim() : "",
    metadata: safeMetadata,
    ipAddress: ipAddress || null,
    userAgent: userAgent || null,
  });
}

export default { createAuditLog, sanitizeMetadata };
