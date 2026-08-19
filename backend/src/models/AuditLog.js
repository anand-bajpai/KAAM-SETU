import mongoose from "mongoose";

/**
 * ============================================================
 * AUDIT LOG MODEL — PHASE 10C-1
 * ============================================================
 *
 * A single, centralized, APPEND-ONLY record of every meaningful
 * state-changing action across the platform (auth, users, admins,
 * workers, bookings, payments, commissions, complaints, services,
 * categories, and security-relevant authorization failures).
 *
 * This is the only place audit events are persisted — every
 * controller/service/middleware in this codebase writes here through
 * services/auditLog.service.js#createAuditLog (or, more commonly,
 * the request-aware wrapper utils/auditLogger.js#logAuditAction),
 * never by constructing an AuditLog document directly. That keeps
 * sanitization (see auditLog.service.js) and actor/actorRole
 * derivation (see auditLogger.js — always from req.user, NEVER from
 * req.body) centralized in one place.
 *
 * IMMUTABILITY (spec section 9): audit logs are append-only. There is
 * intentionally no PUT/PATCH/DELETE route for this collection in this
 * phase (Part 2 only adds a read/list API). As defense-in-depth
 * beyond "we just didn't write those routes", the query-level hooks
 * below make update/delete operations against this model throw
 * outright, so a future accidental `AuditLog.updateOne(...)` /
 * `AuditLog.findByIdAndDelete(...)` fails loudly instead of silently
 * mutating history.
 * ============================================================
 */

// ============================================================
// ACTOR ROLES
// ============================================================
//
// Mirrors User.ROLES (models/User.js) plus "system" for actions that
// happen with no logged-in user behind them — e.g. an automated
// settlement job, a payment-gateway webhook delivery, or any other
// scheduled/system-triggered event (spec section 6).
// ============================================================

export const AUDIT_ACTOR_ROLES = [
  "super_admin",
  "admin",
  "worker",
  "user",
  "system",
];

const auditLogSchema = new mongoose.Schema(
  {
    // ========================================================
    // ACTOR
    // ========================================================
    //
    // Who performed the action. Required for every real, logged-in
    // actor — the ONLY time this may be null is when actorRole is
    // "system" (spec section 6: "Do NOT create fake user IDs" for
    // actions that happen without a logged-in user). Enforced by the
    // validator below rather than a blanket `required: true`, since a
    // blanket requirement would make system actions impossible to
    // record without inventing a fake user, which spec section 6
    // explicitly forbids.
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
      validate: {
        validator: function actorRequiredUnlessSystem(value) {
          if (value) return true;
          return this.actorRole === "system";
        },
        message: "actor is required unless actorRole is 'system'",
      },
    },

    // Denormalized from the actor at write time (see auditLogger.js) —
    // never re-derived later, so a log entry always reflects the
    // role the actor held AT THE TIME of the action, even if their
    // role changes afterward.
    actorRole: {
      type: String,
      enum: {
        values: AUDIT_ACTOR_ROLES,
        message: "Invalid actorRole",
      },
      required: [true, "actorRole is required"],
      index: true,
    },

    // ========================================================
    // ACTION / RESOURCE
    // ========================================================
    //
    // Free-text (not a hard enum) but always sourced from
    // constants/auditActions.js by every call site in this codebase —
    // never a hand-typed string. Kept as plain String (not an enum)
    // so a new action constant never requires a schema migration.
    action: {
      type: String,
      required: [true, "action is required"],
      trim: true,
      index: true,
    },

    // e.g. "User", "Booking", "Payment", "CommissionSettlement",
    // "Complaint", "Service", "Category", "Auth", "System" — see
    // constants/auditActions.js#AUDIT_RESOURCE_TYPES.
    resourceType: {
      type: String,
      required: [true, "resourceType is required"],
      trim: true,
      index: true,
    },

    // The specific document the action was performed on/against.
    // null for actions with no single resource instance (e.g. a
    // failed login against an email that doesn't correspond to any
    // account).
    resourceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },

    // ========================================================
    // CONTEXT
    // ========================================================

    description: {
      type: String,
      trim: true,
      default: "",
    },

    // Sanitized (see services/auditLog.service.js#sanitizeMetadata)
    // before this document is ever created — this field must NEVER
    // receive raw req.body / req.headers. See that service for the
    // full sensitive-key blocklist.
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    ipAddress: {
      type: String,
      default: null,
    },

    userAgent: {
      type: String,
      default: null,
    },

    // ========================================================
    // TIMESTAMP
    // ========================================================
    //
    // Explicit field (rather than schema `timestamps: true`) —
    // audit logs are append-only and never updated, so there is
    // deliberately no `updatedAt` companion field that would imply
    // otherwise.
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
  },
  {
    timestamps: false,
    // Every write to this collection goes through createAuditLog(),
    // which passes a fully-shaped, already-sanitized object — there
    // is no legitimate reason for an unknown field to ever reach
    // here, so keep Mongoose's default strict-mode behavior (silently
    // dropping unknown fields would hide a bug in a caller).
    strict: true,
  }
);

// ============================================================
// INDEXES (spec section 29)
// ============================================================
//
// Single-field indexes on actor/actorRole/action/resourceType/
// resourceId/createdAt are declared inline above (`index: true`).
// The compound index below additionally powers Part 2's "history for
// this specific resource, newest first" query pattern (e.g. "every
// audit event for booking X") without a full collection scan.
// ============================================================

auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });

// Powers "everything a given actor did, newest first" — a common
// Part 2 filter ("show me this admin's activity").
auditLogSchema.index({ actor: 1, createdAt: -1 });

// ============================================================
// IMMUTABILITY GUARDS — defense-in-depth beyond "no route exists"
// ============================================================

function rejectMutation() {
  throw new Error("AuditLog documents are append-only and cannot be updated or deleted");
}

auditLogSchema.pre("updateOne", rejectMutation);
auditLogSchema.pre("updateMany", rejectMutation);
auditLogSchema.pre("findOneAndUpdate", rejectMutation);
auditLogSchema.pre("deleteOne", rejectMutation);
auditLogSchema.pre("deleteMany", rejectMutation);
auditLogSchema.pre("findOneAndDelete", rejectMutation);
auditLogSchema.pre("findOneAndRemove", rejectMutation);

// Blocks re-saving an already-persisted document (e.g. someone
// `AuditLog.findById(id)` then mutating + `.save()`-ing it) while
// still allowing the initial `.create()` / `new AuditLog().save()`
// that every write in this codebase actually uses.
auditLogSchema.pre("save", function blockResave(next) {
  if (!this.isNew) {
    return next(new Error("AuditLog documents are append-only and cannot be updated or deleted"));
  }
  return next();
});

export default mongoose.model("AuditLog", auditLogSchema);
