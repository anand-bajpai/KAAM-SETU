import mongoose from "mongoose";
import User, { WORKER_VERIFICATION_STATUS } from "../models/User.js";
import { canManageCity, cityScopeFilter, applyCityScope } from "../utils/scope.js";
import { sendNotification } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import * as workerSearchService from "../services/workerSearch.service.js";
import * as workerMatchingService from "../services/workerMatching.service.js";
import { logAuditAction } from "../utils/auditLogger.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";
import logger from "../utils/logger.js";
import * as cacheService from "../services/cacheService.js";
import { TTL, CacheKeys } from "../constants/cacheKeys.js";
import { resolveCategories } from "../services/categoryResolver.service.js";
import WorkerDocument, { WORKER_DOCUMENT_TYPES } from "../models/WorkerDocument.js";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";

/**
 * PHASE 13A — GET /api/v1/workers/public is the only worker-discovery
 * endpoint cached in this phase (see PHASE_13A report for why
 * /search and /match — geo-distance sorting, many independent filter
 * combinations — are deliberately deferred rather than force-fit into
 * this same simple key shape). Anything that can change what this
 * endpoint returns for ANY city/category combination (verification
 * status, availability, city, categories) invalidates the whole
 * "workers:public:*" namespace via deleteByPattern — a single worker's
 * update can't be traced back to only the specific city/category keys
 * it affects, so the same "clear the namespace" approach used for
 * services/categories is used here too.
 */
async function invalidatePublicWorkerCache() {
  await cacheService.deleteByPattern(CacheKeys.workersPublicPattern());
}

/**
 * Fire-and-forget wrapper — see the identical pattern (and rationale)
 * in booking.controller.js. The verification-status write has already
 * committed by the time this runs; a notification failure must never
 * surface as a failure of the verification action itself.
 */
function notifyWorkerEvent(payload) {
  sendNotification(payload).catch((error) => {
    logger.error("Notification delivery failed", { event: payload.event, error: error.message });
  });
}

const WORKER_STATUS_EVENT = {
  approved: { event: SOCKET_EVENTS.WORKER_APPROVED, type: NOTIFICATION_TYPES.WORKER_APPROVED },
  rejected: { event: SOCKET_EVENTS.WORKER_REJECTED, type: NOTIFICATION_TYPES.WORKER_REJECTED },
  suspended: { event: SOCKET_EVENTS.WORKER_SUSPENDED, type: NOTIFICATION_TYPES.WORKER_SUSPENDED },
};

const WORKER_STATUS_MESSAGE = {
  approved: "Your worker profile has been approved. You can now accept jobs.",
  rejected: "Your worker profile application was rejected.",
  suspended: "Your worker profile has been suspended.",
};

/**
 * ============================================================
 * WORKER VERIFICATION STATE MACHINE
 * ============================================================
 *
 * pending → under_review
 * under_review → approved
 * under_review → rejected
 * approved → suspended
 * suspended → approved
 *
 * Any transition not listed here is rejected with 409 Conflict.
 * "rejected" is a terminal state in this phase — there is no
 * resubmission path defined yet (see remaining TODOs).
 * ============================================================
 */
export const VERIFICATION_TRANSITIONS = {
  pending: ["under_review"],
  under_review: ["approved", "rejected"],
  approved: ["suspended"],
  rejected: [],
  suspended: ["approved"],
};

/** True if `from` → `to` is a legal step in the state machine above. */
function isValidTransition(from, to) {
  return Array.isArray(VERIFICATION_TRANSITIONS[from]) && VERIFICATION_TRANSITIONS[from].includes(to);
}

/** Reusable guard: 400 if `id` isn't a syntactically valid Mongo ObjectId. */
function isValidObjectId(id) {
  return mongoose.isValidObjectId(id);
}

/**
 * GET /api/v1/workers
 * Admin/super_admin only. Lists worker accounts, with optional filters
 * so an admin dashboard can build "pending approvals" / "approved" tabs.
 *
 *   ?status=pending        → workers awaiting approval (any WORKER_VERIFICATION_STATUS value)
 *   ?city=Mumbai           → workers in a specific city
 *   ?category=electrician  → workers offering a specific category
 *   ?availability=true     → only currently-available workers ("false" for unavailable)
 *
 * Admins only ever see workers inside their own `managedCities`;
 * super_admin sees everyone.
 */
export async function listWorkers(req, res, next) {
  try {
    const { status, city, category, availability } = req.query;
    const criteria = { role: "worker" };

    if (status) {
      if (!WORKER_VERIFICATION_STATUS.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Invalid status filter. Must be one of: ${WORKER_VERIFICATION_STATUS.join(", ")}`,
        });
      }
      criteria["workerProfile.verificationStatus"] = status;
    }

    // An explicit ?city= only narrows: it is ANDed with the admin's scope by
    // applyCityScope() below, never written over it.
    if (city) criteria["workerProfile.city"] = city;

    if (category) criteria["workerProfile.categories"] = category;

    if (availability === "true" || availability === "false") {
      criteria["workerProfile.isAvailable"] = availability === "true";
    }

    const filter = applyCityScope(req.user, "workerProfile.city", criteria);
    const workers = await User.find(filter).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workers/stats
 * Admin/super_admin only. Worker counts by verification status, scoped
 * to the admin's managedCities (super_admin gets platform-wide numbers).
 * Powers the "pending verification" / "approved workers" dashboard cards.
 */
export async function getWorkerStats(req, res, next) {
  try {
    const filter = { role: "worker", ...cityScopeFilter(req.user, "workerProfile.city") };

    const results = await User.aggregate([
      { $match: filter },
      { $group: { _id: "$workerProfile.verificationStatus", count: { $sum: 1 } } },
    ]);

    const byStatus = { pending: 0, under_review: 0, approved: 0, rejected: 0, suspended: 0 };
    let total = 0;
    for (const row of results) {
      byStatus[row._id] = row.count;
      total += row.count;
    }

    res.status(200).json({
      success: true,
      stats: {
        total,
        pendingVerification: byStatus.pending + byStatus.under_review,
        approved: byStatus.approved,
        ...byStatus,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workers/public
 * Public — what customers see when browsing. Only APPROVED and
 * available workers, and only the fields relevant to a customer
 * (no email/phone/createdBy — that's not their business to see here).
 */
export async function listPublicWorkers(req, res, next) {
  try {
    const { category, city } = req.query;
    const filter = {
      role: "worker",
      isActive: true,
      "workerProfile.verificationStatus": "approved",
      "workerProfile.isAvailable": true,
    };

    if (category) filter["workerProfile.categories"] = category;
    if (city) filter["workerProfile.city"] = city;

    const cacheKey = CacheKeys.workersPublic({ category, city });
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, count: cached.length, workers: cached });
    }

    // Allow-list only (Phase 18). Previously selected the whole workerProfile,
    // which exposed address, location, verifiedBy/verifiedAt and rejectionReason.
    const workers = await User.find(filter).select(workerSearchService.PUBLIC_PROJECTION);
    await cacheService.set(cacheKey, workers, TTL.WORKERS_PUBLIC);
    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * ============================================================
 * PHASE 8 — WORKER SEARCH + LOCATION MATCHING
 * ============================================================
 */

/**
 * GET /api/v1/workers/search
 * Public. Category/city/rating/distance search over approved +
 * available workers only. See services/workerSearch.service.js for
 * all query-building — this stays a thin HTTP wrapper.
 */
export async function searchWorkers(req, res, next) {
  try {
    const { workers, pagination } = await workerSearchService.searchWorkers(req.query);
    res.status(200).json({ success: true, count: workers.length, pagination, workers });
  } catch (error) {
    if (error instanceof workerSearchService.ServiceError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
}

/**
 * GET /api/v1/workers/match
 * Public. Top-N smart-matched workers for a category/location, using
 * the shared ranking logic in services/workerMatching.service.js
 * (verified + available + category hard filters, then distance >
 * rating > completed jobs).
 */
export async function getMatchingWorkers(req, res, next) {
  try {
    const { category, latitude, longitude, radius, city, limit } = req.query;

    if (!category) {
      return res.status(400).json({ success: false, message: "category is required" });
    }

    const workers = await workerMatchingService.findMatchingWorkers({
      category,
      city,
      latitude,
      longitude,
      radius,
      limit,
    });

    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workers/profile/:id
 * Public worker profile — categories, city, rating, review summary,
 * recent reviews, availability. Reuses Phase 7's rating/review data
 * rather than recalculating anything (see workerSearch.service.js).
 */
export async function getWorkerProfileById(req, res, next) {
  try {
    const result = await workerSearchService.getWorkerProfile(req.params.id);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    if (error instanceof workerSearchService.ServiceError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
}

/**
 * GET /api/v1/workers/:id
 * Visibility depends on who's asking:
 *
 *   super_admin → full worker document, any worker
 *   admin       → full worker document, only inside managedCities
 *   worker      → full worker document, only their OWN profile
 *   user        → limited public fields, and only if the worker is
 *                 approved & active (otherwise 404, so a customer can't
 *                 probe for the existence of unapproved workers)
 */
export async function getWorkerById(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid worker id" });
    }

    const requester = req.user;

    // A worker asking for their own profile — identity comes from the
    // token (req.user._id), never trust a body/param claiming otherwise.
    if (requester.role === "worker") {
      if (id !== requester._id.toString()) {
        return res.status(403).json({ success: false, message: "You can only view your own worker profile" });
      }
      return res.status(200).json({ success: true, worker: requester });
    }

    if (requester.role === "user") {
      // Customers get the same public allow-list as the listing (Phase 18).
      const worker = await User.findOne({
        _id: id,
        role: "worker",
        isActive: true,
        "workerProfile.verificationStatus": "approved",
      }).select(workerSearchService.PUBLIC_PROJECTION);

      if (!worker) {
        return res.status(404).json({ success: false, message: "Worker not found" });
      }

      return res.status(200).json({ success: true, worker });
    }

    // admin / super_admin — policy from SECURITY_MATRIX.md (GET /workers/:id) and
    // the same permission the worker list requires (Phase 19):
    //   - super_admin: full profile. requester.hasPermission() is true for it.
    //   - admin with manage_workers, inside managedCities: full staff profile.
    //   - admin without manage_workers, inside managedCities: public fields only,
    //     for approved and active workers. Other workers are denied (403) so a
    //     non-managing admin cannot learn the status of pending or suspended workers.
    //   - admin outside managedCities: 403 (unchanged).
    const canViewStaffProfile = requester.hasPermission("manage_workers");

    // Gate on the minimal fields first, so the response shape is chosen only after
    // the city and status checks have passed.
    const gate = await User.findOne({ _id: id, role: "worker" }).select(
      "isActive workerProfile.city workerProfile.verificationStatus"
    );
    if (!gate) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    if (requester.role === "admin" && !canManageCity(requester, gate.workerProfile?.city)) {
      return res.status(403).json({ success: false, message: "This worker is outside your managed cities" });
    }

    if (!canViewStaffProfile) {
      if (!gate.isActive || gate.workerProfile?.verificationStatus !== "approved") {
        return res.status(403).json({
          success: false,
          message: "Missing required permission: 'manage_workers'",
        });
      }
      const publicWorker = await User.findOne({ _id: id, role: "worker" }).select(
        workerSearchService.PUBLIC_PROJECTION
      );
      if (!publicWorker) {
        return res.status(404).json({ success: false, message: "Worker not found" });
      }
      return res.status(200).json({ success: true, worker: publicWorker });
    }

    const worker = await User.findOne({ _id: id, role: "worker" });
    return res.status(200).json({ success: true, worker });
  } catch (error) {
    next(error);
  }
}

/**
 * Shared core for every verification-status transition. Not exported —
 * verifyWorker/rejectWorker/suspendWorker below are thin, explicit
 * wrappers around this so the actual state-change logic lives in one
 * place instead of being copy-pasted per status.
 *
 * Enforces the VERIFICATION_TRANSITIONS state machine — an out-of-order
 * transition (e.g. pending → approved, or rejected → anything) is
 * rejected with 409 rather than silently applied.
 */
async function setWorkerVerificationStatus(req, res, next, forcedStatus) {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid worker id" });
    }

    const status = forcedStatus || req.body.status;

    if (!status || !WORKER_VERIFICATION_STATUS.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `status must be one of: ${WORKER_VERIFICATION_STATUS.join(", ")}`,
      });
    }

    const worker = await User.findOne({ _id: id, role: "worker" });

    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    // Admin (not super_admin) can only act on workers inside their managed cities.
    if (req.user.role === "admin" && !canManageCity(req.user, worker.workerProfile?.city)) {
      return res.status(403).json({
        success: false,
        message: "This worker is outside your managed cities",
      });
    }

    const currentStatus = worker.workerProfile.verificationStatus;
    // Captured BEFORE the transition below overwrites it — used only
    // to distinguish WORKER_APPROVED from WORKER_REACTIVATED for the
    // audit log (see notifyWorkerEvent-adjacent block further down).
    const previousStatus = currentStatus;

    if (!isValidTransition(currentStatus, status)) {
      return res.status(409).json({
        success: false,
        message: `Cannot move a worker from '${currentStatus}' to '${status}'`,
        allowedNextStates: VERIFICATION_TRANSITIONS[currentStatus] || [],
      });
    }

    // Audit fields: who changed it, and when. Never erased by later
    // transitions — each transition simply overwrites with the latest
    // reviewer/timestamp, which is the intended "most recent action" record.
    worker.workerProfile.verificationStatus = status;
    worker.workerProfile.verifiedBy = req.user._id;
    worker.workerProfile.verifiedAt = new Date();

    if (status === "approved") {
      worker.workerProfile.isAvailable = true;
      worker.workerProfile.rejectionReason = "";
    } else {
      // rejected / suspended / under_review all mean "cannot take jobs".
      worker.workerProfile.isAvailable = false;
    }

    if (status === "rejected" && req.body.reason) {
      worker.workerProfile.rejectionReason = String(req.body.reason).trim();
    }

    await worker.save();
    await invalidatePublicWorkerCache();

    const messages = {
      approved: "Worker approved",
      rejected: "Worker application rejected",
      suspended: "Worker suspended",
      under_review: "Worker marked as under review",
    };

    // Only approved/rejected/suspended are worker-facing real-time events —
    // under_review is an internal admin-side bookkeeping state the worker
    // doesn't need pushed to them immediately (they'll see it on next load).
    const statusEvent = WORKER_STATUS_EVENT[status];
    if (statusEvent) {
      notifyWorkerEvent({
        recipientId: worker._id,
        room: ROOMS.worker(worker._id.toString()),
        event: statusEvent.event,
        type: statusEvent.type,
        title: messages[status],
        message: WORKER_STATUS_MESSAGE[status],
        data: { workerId: worker._id, status },
      });
    }

    res.status(200).json({ success: true, message: messages[status], worker });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/workers/:id/verification
 * Admin/super_admin only (requires "verify_workers" permission for admins).
 * Body: { status: "under_review" | "approved" | "rejected" | "suspended", reason? }
 *
 * This is the primary, general-purpose endpoint for moving a worker
 * through the verification workflow. Every transition is validated
 * against VERIFICATION_TRANSITIONS above.
 */
export async function verifyWorker(req, res, next) {
  return setWorkerVerificationStatus(req, res, next, null);
}

/**
 * PATCH /api/v1/workers/:id/reject
 * Convenience wrapper kept for backward compatibility with existing
 * frontend calls — equivalent to PATCH /:id/verification { status: "rejected" }.
 * Still goes through the same transition validation (only legal from "under_review").
 */
export async function rejectWorker(req, res, next) {
  return setWorkerVerificationStatus(req, res, next, "rejected");
}

/**
 * PATCH /api/v1/workers/:id/suspend
 * Equivalent to PATCH /:id/verification { status: "suspended" }. Only
 * legal from "approved". A previously approved worker can be pulled out
 * of active rotation without losing their history (unlike deactivating
 * the whole account).
 */
export async function suspendWorker(req, res, next) {
  return setWorkerVerificationStatus(req, res, next, "suspended");
}

/**
 * PATCH /api/v1/workers/me/availability
 * Worker only — toggles their OWN availability. Identity comes from
 * req.user (the authenticated token), never from a body/param id.
 *
 * Only an "approved" worker may be available for jobs — pending,
 * under_review, rejected, and suspended workers are always forced
 * unavailable and get a 403 if they try to flip this themselves.
 */
export async function updateMyAvailability(req, res, next) {
  try {
    const { isAvailable } = req.body;

    if (typeof isAvailable !== "boolean") {
      return res.status(400).json({ success: false, message: "isAvailable (boolean) is required" });
    }

    const worker = await User.findOne({ _id: req.user._id, role: "worker" });
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    if (worker.workerProfile.verificationStatus !== "approved") {
      return res.status(403).json({
        success: false,
        message: "Only an approved worker can change availability",
      });
    }

    worker.workerProfile.isAvailable = isAvailable;
    await worker.save();
    await invalidatePublicWorkerCache();

    res.status(200).json({ success: true, message: "Availability updated", worker });
  } catch (error) {
    next(error);
  }
}

// Fields a worker is allowed to change about themselves. Everything else
// (role, verificationStatus, verifiedBy, verifiedAt, rating, completedJobs,
// createdBy, isActive, isAvailable) is intentionally excluded here even if
// present in req.body — privileged fields are never taken from the client.
const SELF_EDITABLE_TOP_LEVEL_FIELDS = ["name", "phone"];
const SELF_EDITABLE_PROFILE_FIELDS = ["categories", "city", "bio", "skills", "experience", "address"];

/**
 * PATCH /api/v1/workers/me
 * Worker only — updates their OWN profile. Whitelist-based: only the
 * fields listed above are ever read from req.body, so a worker can't
 * smuggle in role/verificationStatus/etc. by including them in the payload.
 */
export async function updateMyProfile(req, res, next) {
  try {
    const worker = await User.findOne({ _id: req.user._id, role: "worker" });
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    // PHASE 8 — optional GeoJSON coordinates, only set when the worker
    // (or their device, via an explicit "Use my location" action —
    // never requested automatically, see frontend WorkerSearch.jsx)
    // supplies both latitude and longitude. City-only workers are
    // completely unaffected: this never overwrites `city`, and an
    // absent/invalid pair simply leaves `location` untouched.
    if (req.body.latitude !== undefined && req.body.longitude !== undefined) {
      const lat = Number(req.body.latitude);
      const lng = Number(req.body.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ success: false, message: "Invalid latitude/longitude" });
      }
      worker.workerProfile.location = { type: "Point", coordinates: [lng, lat] };
    }

    for (const field of SELF_EDITABLE_TOP_LEVEL_FIELDS) {
      if (req.body[field] !== undefined) {
        worker[field] = typeof req.body[field] === "string" ? req.body[field].trim() : req.body[field];
      }
    }

    for (const field of SELF_EDITABLE_PROFILE_FIELDS) {
      if (req.body[field] === undefined) continue;

      if (field === "categories" || field === "skills") {
        if (!Array.isArray(req.body[field])) {
          return res.status(400).json({ success: false, message: `${field} must be an array` });
        }
        if (field === "categories") {
          const categoryResult = await resolveCategories(req.body.categories);
          if (!categoryResult.ok) {
            return res.status(400).json({ success: false, message: categoryResult.message });
          }
          worker.workerProfile.categories = categoryResult.categories;
        } else {
          worker.workerProfile[field] = req.body[field].map((item) => String(item).trim());
        }
      } else if (field === "experience") {
        worker.workerProfile.experience = Number(req.body.experience) || 0;
      } else {
        worker.workerProfile[field] =
          typeof req.body[field] === "string" ? req.body[field].trim() : req.body[field];
      }
    }

    if (worker.workerProfile.categories && worker.workerProfile.categories.length === 0) {
      return res.status(400).json({ success: false, message: "At least one category is required" });
    }

    await worker.save();
    // categories/city are part of the public workers cache key/filter —
    // invalidate whenever a worker can change either (spec section 13).
    await invalidatePublicWorkerCache();

    res.status(200).json({ success: true, message: "Profile updated", worker });
  } catch (error) {
    next(error);
  }
}

// ============================================================
// WORKER VERIFICATION DOCUMENTS
// ============================================================
//
// GET  /api/v1/workers/me/documents   — which document types are uploaded
// POST /api/v1/workers/me/documents   — multipart: docType + document (file)
//
// Files go to Cloudinary as private assets; responses never include the
// Cloudinary public_id or any file URL.
// ============================================================

function toPublicDocument(doc) {
  return {
    docType: doc.docType,
    mimeType: doc.mimeType || "",
    uploadedAt: doc.uploadedAt,
  };
}

export async function listMyDocuments(req, res, next) {
  try {
    const docs = await WorkerDocument.find({ worker: req.user._id })
      .select("docType mimeType uploadedAt")
      .lean();

    return res.status(200).json({ success: true, documents: docs.map(toPublicDocument) });
  } catch (error) {
    return next(error);
  }
}

export async function uploadMyDocument(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const docType = String(req.body?.docType || "");
    if (!WORKER_DOCUMENT_TYPES.includes(docType)) {
      return res.status(400).json({ success: false, message: "Unknown document type" });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: "No document file provided" });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        success: false,
        message: "Document upload is not available — Cloudinary is not configured in this environment.",
      });
    }

    const worker = await User.findOne({ _id: req.user._id, role: "worker" }).select("_id").lean();
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `kaamsetu/worker-documents/${worker._id}`,
          public_id: docType,
          overwrite: true,
          type: "private", // not reachable by a plain URL
          resource_type: "auto", // images and PDFs
        },
        (error, result) => {
          if (error) return reject(error);
          return resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });

    const doc = await WorkerDocument.findOneAndUpdate(
      { worker: worker._id, docType },
      {
        $set: {
          publicId: uploadResult.public_id,
          resourceType: uploadResult.resource_type,
          format: uploadResult.format || "",
          mimeType: req.file.mimetype,
          uploadedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true }
    );

    logAuditAction(req, {
      action: AUDIT_ACTIONS.USER_UPDATED,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: worker._id,
      description: `Worker uploaded verification document (${docType})`,
      actor: req.user,
    });

    return res.status(200).json({
      success: true,
      message: "Document uploaded",
      document: toPublicDocument(doc),
    });
  } catch (error) {
    return next(error);
  }
}

// ============================================================
// ADMIN: VIEW A WORKER'S VERIFICATION DOCUMENTS
// ============================================================
//
// GET /api/v1/workers/:id/documents
//
// Admins see documents only for workers in their managed cities (same rule
// as GET /workers/:id). Each document comes with a short-lived signed URL,
// because the files are private in Cloudinary.
// ============================================================

const DOCUMENT_LINK_TTL_SECONDS = 5 * 60;

export async function listWorkerDocuments(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid worker id" });
    }

    const worker = await User.findOne({ _id: id, role: "worker" }).select("workerProfile.city").lean();
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    if (!canManageCity(req.user, worker.workerProfile?.city)) {
      return res.status(403).json({ success: false, message: "This worker is outside your managed cities" });
    }

    const docs = await WorkerDocument.find({ worker: worker._id }).sort({ docType: 1 }).lean();
    const expiresAt = Math.floor(Date.now() / 1000) + DOCUMENT_LINK_TTL_SECONDS;

    const documents = docs.map((doc) => {
      let downloadUrl = null;
      if (isCloudinaryConfigured() && doc.format) {
        downloadUrl = cloudinary.utils.private_download_url(doc.publicId, doc.format, {
          resource_type: doc.resourceType,
          type: "private",
          expires_at: expiresAt,
        });
      }
      return { ...toPublicDocument(doc), downloadUrl };
    });

    return res.status(200).json({ success: true, documents });
  } catch (error) {
    return next(error);
  }
}
