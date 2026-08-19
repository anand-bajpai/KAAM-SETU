import mongoose from "mongoose";
import AuditLog, { AUDIT_ACTOR_ROLES } from "../models/AuditLog.js";
import { AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";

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

/**
 * ============================================================
 * AUDIT LOG QUERY SERVICE — PHASE 10C-2
 * ============================================================
 *
 * Read-side of the audit trail: listing (paginated/filtered/searched)
 * + single-record detail, both scoped to the acting admin's
 * `adminProfile.managedCities` (super_admin sees everything). This
 * section never touches createAuditLog() above — creation logic is
 * untouched, per the phase spec.
 * ============================================================
 */

export class AuditLogQueryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Resource types with no per-record city (spec section 12/32): Service
// and Category are platform-wide/global everywhere else in this
// codebase (routes/adminService.routes.js, routes/adminCategory.routes.js
// both say "Not city-scoped") — so an admin with `view_audit_logs` may
// see audit events for them regardless of managedCities. Every other
// resource type must resolve to a real city inside the admin's scope,
// or the event is hidden from them entirely (fail closed).
const SCOPE_EXEMPT_RESOURCE_TYPES = [AUDIT_RESOURCE_TYPES.SERVICE, AUDIT_RESOURCE_TYPES.CATEGORY];

// Exported (alongside AuditLogQueryError above) so the DB-free parts of
// this module's query logic can be unit tested without a running
// MongoDB — see src/services/__tests__/auditLog.service.unit.test.js,
// same convention as category.service.js exporting `slugify`.
export function clampPage(page) {
  const parsed = parseInt(page, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_PAGE;
}

export function clampLimit(limit) {
  const parsed = parseInt(limit, 10);
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_LIMIT;
  return Math.min(parsed, MAX_LIMIT);
}

export function isValidObjectId(value) {
  return typeof value === "string" && mongoose.isValidObjectId(value);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parses dateFrom/dateTo into a Mongo range against `createdAt`.
 * Throws AuditLogQueryError(400, ...) on an invalid date rather than
 * silently ignoring it (spec section 9/35 test case 10).
 */
export function buildDateRangeFilter(dateFrom, dateTo) {
  const range = {};

  if (dateFrom !== undefined) {
    const from = new Date(dateFrom);
    if (Number.isNaN(from.getTime())) {
      throw new AuditLogQueryError(400, "Invalid 'dateFrom' date");
    }
    range.$gte = from;
  }

  if (dateTo !== undefined) {
    const to = new Date(dateTo);
    if (Number.isNaN(to.getTime())) {
      throw new AuditLogQueryError(400, "Invalid 'dateTo' date");
    }
    // Inclusive of the whole day when only a date (no time) is given.
    to.setHours(23, 59, 59, 999);
    range.$lte = to;
  }

  return Object.keys(range).length ? { createdAt: range } : null;
}

/**
 * Whitelisted, exact-match filters ONLY (spec sections 7/12/18) — this
 * is the single place req.query is read for filtering. Never spread
 * req.query directly into a Mongo filter.
 */
export function buildWhitelistedFilter(query = {}) {
  const filter = {};

  if (query.action) filter.action = String(query.action).trim();
  if (query.resourceType) filter.resourceType = String(query.resourceType).trim();

  if (query.actorRole) {
    if (!AUDIT_ACTOR_ROLES.includes(query.actorRole)) {
      throw new AuditLogQueryError(400, `Invalid 'actorRole' — must be one of ${AUDIT_ACTOR_ROLES.join(", ")}`);
    }
    filter.actorRole = query.actorRole;
  }

  if (query.actor !== undefined) {
    if (!isValidObjectId(query.actor)) {
      throw new AuditLogQueryError(400, "Invalid 'actor' id");
    }
    filter.actor = new mongoose.Types.ObjectId(query.actor);
  }

  if (query.resourceId !== undefined) {
    if (!isValidObjectId(query.resourceId)) {
      throw new AuditLogQueryError(400, "Invalid 'resourceId'");
    }
    filter.resourceId = new mongoose.Types.ObjectId(query.resourceId);
  }

  const dateFilter = buildDateRangeFilter(query.dateFrom, query.dateTo);
  if (dateFilter) Object.assign(filter, dateFilter);

  return filter;
}

/**
 * Free-text search (spec section 8) — restricted to a small,
 * non-sensitive whitelist of string fields, and capped in length so a
 * pathologically long `search` value can never build an expensive
 * regex. Never a raw/unescaped regex from client input.
 */
export function buildSearchFilter(search) {
  if (!search) return null;
  const term = String(search).trim().slice(0, 200);
  if (!term) return null;

  const pattern = new RegExp(escapeRegex(term), "i");
  return {
    $or: [{ description: pattern }, { action: pattern }, { resourceType: pattern }],
  };
}

/**
 * Aggregation stages that join in just enough of the related resource
 * (Booking/Complaint/User/Payment/CommissionSettlement) to compute
 * each log's associated city, WITHOUT ever populating a full
 * document — every sub-pipeline projects only the one field it needs
 * (spec section 33: minimal projection, avoid unnecessary populate).
 *
 * Each $lookup's own pipeline is gated by `resourceType` via $expr so
 * it can never accidentally match a same-valued resourceId belonging
 * to a different resource type.
 */
function scopeResolutionStages() {
  return [
    {
      $lookup: {
        from: "bookings",
        let: { rid: "$resourceId", rtype: "$resourceType" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$$rtype", AUDIT_RESOURCE_TYPES.BOOKING] }, { $eq: ["$_id", "$$rid"] }] } } },
          { $project: { _id: 0, city: 1 } },
        ],
        as: "_bookingScope",
      },
    },
    {
      $lookup: {
        from: "complaints",
        let: { rid: "$resourceId", rtype: "$resourceType" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$$rtype", AUDIT_RESOURCE_TYPES.COMPLAINT] }, { $eq: ["$_id", "$$rid"] }] } } },
          { $project: { _id: 0, city: 1 } },
        ],
        as: "_complaintScope",
      },
    },
    {
      $lookup: {
        from: "users",
        let: { rid: "$resourceId", rtype: "$resourceType" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$$rtype", AUDIT_RESOURCE_TYPES.USER] }, { $eq: ["$_id", "$$rid"] }] } } },
          { $project: { _id: 0, city: "$workerProfile.city" } },
        ],
        as: "_userScope",
      },
    },
    {
      $lookup: {
        from: "payments",
        let: { rid: "$resourceId", rtype: "$resourceType" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$$rtype", AUDIT_RESOURCE_TYPES.PAYMENT] }, { $eq: ["$_id", "$$rid"] }] } } },
          { $lookup: { from: "bookings", localField: "booking", foreignField: "_id", as: "_b" } },
          { $unwind: { path: "$_b", preserveNullAndEmptyArrays: true } },
          { $project: { _id: 0, city: "$_b.city" } },
        ],
        as: "_paymentScope",
      },
    },
    {
      $lookup: {
        from: "commissionsettlements",
        let: { rid: "$resourceId", rtype: "$resourceType" },
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ["$$rtype", AUDIT_RESOURCE_TYPES.COMMISSION_SETTLEMENT] }, { $eq: ["$_id", "$$rid"] }] },
            },
          },
          { $lookup: { from: "payments", localField: "payment", foreignField: "_id", as: "_p" } },
          { $unwind: { path: "$_p", preserveNullAndEmptyArrays: true } },
          { $lookup: { from: "bookings", localField: "_p.booking", foreignField: "_id", as: "_b" } },
          { $unwind: { path: "$_b", preserveNullAndEmptyArrays: true } },
          { $project: { _id: 0, city: "$_b.city" } },
        ],
        as: "_settlementScope",
      },
    },
    {
      $addFields: {
        _scopeCity: {
          $switch: {
            branches: [
              { case: { $eq: ["$resourceType", AUDIT_RESOURCE_TYPES.BOOKING] }, then: { $arrayElemAt: ["$_bookingScope.city", 0] } },
              { case: { $eq: ["$resourceType", AUDIT_RESOURCE_TYPES.COMPLAINT] }, then: { $arrayElemAt: ["$_complaintScope.city", 0] } },
              { case: { $eq: ["$resourceType", AUDIT_RESOURCE_TYPES.USER] }, then: { $arrayElemAt: ["$_userScope.city", 0] } },
              { case: { $eq: ["$resourceType", AUDIT_RESOURCE_TYPES.PAYMENT] }, then: { $arrayElemAt: ["$_paymentScope.city", 0] } },
              {
                case: { $eq: ["$resourceType", AUDIT_RESOURCE_TYPES.COMMISSION_SETTLEMENT] },
                then: { $arrayElemAt: ["$_settlementScope.city", 0] },
              },
            ],
            default: null,
          },
        },
        _scopeExempt: { $in: ["$resourceType", SCOPE_EXEMPT_RESOURCE_TYPES] },
      },
    },
  ];
}

/**
 * Final $match restricting to the admin's managedCities (or the
 * scope-exempt resource types above). An admin with NO managedCities
 * yet matches nothing — same fail-closed convention as
 * utils/scope.js#cityScopeFilter — never silently widened to "all".
 */
function scopeMatchStage(actingUser) {
  const managedCities = actingUser.adminProfile?.managedCities || [];
  return {
    $match: {
      $or: [{ _scopeExempt: true }, { _scopeCity: { $in: managedCities } }],
    },
  };
}

// Helper-only fields added by scopeResolutionStages() — stripped
// before results are ever serialized back to the caller.
const SCOPE_HELPER_FIELDS = {
  _bookingScope: 0,
  _complaintScope: 0,
  _userScope: 0,
  _paymentScope: 0,
  _settlementScope: 0,
  _scopeCity: 0,
  _scopeExempt: 0,
};

/**
 * Minimal actor projection (spec section 33) — never a full User
 * document, just enough for the table ("Actor" column) to render a
 * name instead of a bare ObjectId.
 */
function actorLookupStages() {
  return [
    { $lookup: { from: "users", localField: "actor", foreignField: "_id", as: "_actor" } },
    { $unwind: { path: "$_actor", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        actor: {
          $cond: [{ $ifNull: ["$_actor", false] }, { _id: "$_actor._id", name: "$_actor.name", role: "$_actor.role" }, null],
        },
      },
    },
    { $project: { _actor: 0 } },
  ];
}

/**
 * ------------------------------------------------------------
 * queryAuditLogs
 * ------------------------------------------------------------
 * GET /admin/audit-logs. Whitelisted filters + safe search +
 * pagination (spec sections 6-8, 18-19), admin city-scope enforced
 * server-side (spec sections 3, 12, 32) via aggregation — a plain
 * `AuditLog.find(req.query)` is never used.
 *
 * @param {import("mongoose").Document} actingUser - req.user (admin or super_admin)
 * @param {object} query - req.query
 */
export async function queryAuditLogs(actingUser, query = {}) {
  const page = clampPage(query.page);
  const limit = clampLimit(query.limit);

  const filter = buildWhitelistedFilter(query);
  const searchFilter = buildSearchFilter(query.search);
  if (searchFilter) Object.assign(filter, searchFilter.$or ? { $or: searchFilter.$or } : searchFilter);

  const pipeline = [{ $match: filter }];

  if (actingUser.role !== "super_admin") {
    pipeline.push(...scopeResolutionStages(), scopeMatchStage(actingUser), { $project: SCOPE_HELPER_FIELDS });
  }

  pipeline.push(...actorLookupStages());

  // Sort is fixed to createdAt DESC — never an arbitrary client-supplied
  // sort field (spec section 19).
  pipeline.push({
    $facet: {
      data: [{ $sort: { createdAt: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
      totalCount: [{ $count: "count" }],
    },
  });

  const [result] = await AuditLog.aggregate(pipeline);
  const rawLogs = result?.data || [];
  const total = result?.totalCount?.[0]?.count || 0;

  // Defense-in-depth (spec section 15) — see the same re-sanitization
  // in getAuditLogById below. The table view doesn't show metadata at
  // all (spec section 22), but the field is still present on each
  // list item, so it gets the same treatment as the detail endpoint.
  const logs = rawLogs.map((log) => ({
    id: log._id,
    actor: log.actor || null,
    actorRole: log.actorRole,
    action: log.action,
    resourceType: log.resourceType,
    resourceId: log.resourceId,
    description: log.description,
    metadata: sanitizeMetadata(log.metadata),
    createdAt: log.createdAt,
  }));

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Resolves the city a single audit log's resource is associated with
 * (mirrors scopeResolutionStages() above, but as plain queries for a
 * single-document lookup rather than an aggregation) — used only by
 * getAuditLogById, where there is exactly one document to check.
 *
 * @returns {Promise<{ exempt: boolean, city: string|null }>}
 */
async function resolveResourceScope(log) {
  if (SCOPE_EXEMPT_RESOURCE_TYPES.includes(log.resourceType)) {
    return { exempt: true, city: null };
  }

  if (!log.resourceId) {
    return { exempt: false, city: null };
  }

  // Lazy imports avoid a circular-import edge case (models importing
  // services indirectly) — every other admin service in this codebase
  // imports its models at the top; done inline here only because this
  // is the one place a single service needs five unrelated models
  // purely for a read-only city lookup.
  const [{ default: Booking }, { default: Complaint }, { default: User }, { default: Payment }, { default: CommissionSettlement }] =
    await Promise.all([
      import("../models/Booking.js"),
      import("../models/Complaint.js"),
      import("../models/User.js"),
      import("../models/Payment.js"),
      import("../models/CommissionSettlement.js"),
    ]);

  switch (log.resourceType) {
    case AUDIT_RESOURCE_TYPES.BOOKING: {
      const booking = await Booking.findById(log.resourceId).select("city").lean();
      return { exempt: false, city: booking?.city || null };
    }
    case AUDIT_RESOURCE_TYPES.COMPLAINT: {
      const complaint = await Complaint.findById(log.resourceId).select("city").lean();
      return { exempt: false, city: complaint?.city || null };
    }
    case AUDIT_RESOURCE_TYPES.USER: {
      const user = await User.findById(log.resourceId).select("workerProfile.city").lean();
      return { exempt: false, city: user?.workerProfile?.city || null };
    }
    case AUDIT_RESOURCE_TYPES.PAYMENT: {
      const payment = await Payment.findById(log.resourceId).select("booking").lean();
      if (!payment?.booking) return { exempt: false, city: null };
      const booking = await Booking.findById(payment.booking).select("city").lean();
      return { exempt: false, city: booking?.city || null };
    }
    case AUDIT_RESOURCE_TYPES.COMMISSION_SETTLEMENT: {
      const settlement = await CommissionSettlement.findById(log.resourceId).select("payment").lean();
      if (!settlement?.payment) return { exempt: false, city: null };
      const payment = await Payment.findById(settlement.payment).select("booking").lean();
      if (!payment?.booking) return { exempt: false, city: null };
      const booking = await Booking.findById(payment.booking).select("city").lean();
      return { exempt: false, city: booking?.city || null };
    }
    default:
      // Auth/System/anything else — no safe city association exists
      // (spec section 12): never exposed to a scoped admin.
      return { exempt: false, city: null };
  }
}

/**
 * ------------------------------------------------------------
 * getAuditLogById
 * ------------------------------------------------------------
 * GET /admin/audit-logs/:id. super_admin: global access. admin: only
 * if the resolved resource city is inside their managedCities (spec
 * section 5). Throws 400 (bad id), 404 (not found), or 403
 * (out-of-scope).
 */
export async function getAuditLogById(actingUser, id) {
  if (!isValidObjectId(id)) {
    throw new AuditLogQueryError(400, "Invalid audit log id");
  }

  const log = await AuditLog.findById(id).populate("actor", "name role").lean();
  if (!log) {
    throw new AuditLogQueryError(404, "Audit log not found");
  }

  if (actingUser.role !== "super_admin") {
    const { exempt, city } = await resolveResourceScope(log);
    const managedCities = actingUser.adminProfile?.managedCities || [];
    if (!exempt && !(city && managedCities.includes(city))) {
      // Same "don't confirm existence of out-of-scope data" posture as
      // the rest of this codebase's admin scope checks — 403 (an
      // authenticated, permitted admin, just outside their scope) is
      // consistent with adminBooking/complaint/settlement services.
      throw new AuditLogQueryError(403, "This audit log is outside your managed scope");
    }
  }

  return {
    id: log._id,
    actor: log.actor ? { _id: log.actor._id, name: log.actor.name, role: log.actor.role } : null,
    actorRole: log.actorRole,
    action: log.action,
    resourceType: log.resourceType,
    resourceId: log.resourceId,
    description: log.description,
    // Defense-in-depth (spec section 15): metadata is already
    // sanitized at write time (createAuditLog above), but re-running
    // it here means a bug/regression in the write path can never leak
    // a sensitive key through the read path.
    metadata: sanitizeMetadata(log.metadata),
    createdAt: log.createdAt,
  };
}

export default { createAuditLog, sanitizeMetadata, queryAuditLogs, getAuditLogById, AuditLogQueryError };
