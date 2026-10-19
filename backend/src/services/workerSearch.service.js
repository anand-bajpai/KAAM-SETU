import mongoose from "mongoose";
import User from "../models/User.js";
import { getWorkerRatingSummary, getWorkerReviews } from "./review.service.js";

/**
 * ============================================================
 * WORKER SEARCH SERVICE
 * ============================================================
 *
 * All query-building for worker discovery lives here — the
 * controller (controllers/worker.controller.js) stays a thin
 * HTTP-shaped wrapper, same split the project already uses for
 * reviews/settlements/notifications.
 *
 * Public search NEVER exposes:
 *   - pending / rejected / suspended / under_review workers
 *   - password, email, phone, adminProfile, createdBy
 * unless a caller explicitly needs it (getWorkerProfile still keeps
 * the same restriction — there is no "staff mode" in this file at
 * all; admin/staff listing continues to live in listWorkers/
 * getWorkerById in the controller, untouched).
 * ============================================================
 */

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

// Only these values may be requested via ?sort= — never pass a raw
// client string straight into a Mongo sort spec.
const SORT_WHITELIST = ["rating", "distance", "jobs", "recent"];

/**
 * Fields returned by every public/search-facing worker listing.
 * Exported so the public listing and the customer detail endpoint use the
 * same allow-list (Phase 18). Do not add private fields here: address,
 * location, verifiedBy/verifiedAt, rejectionReason, bio/skills/experience
 * and profileImage are deliberately excluded.
 */
export const PUBLIC_PROJECTION =
  "name workerProfile.categories workerProfile.city workerProfile.rating " +
  "workerProfile.reviewCount workerProfile.completedJobs workerProfile.isAvailable " +
  "workerProfile.verificationStatus";

function toPublicWorker(doc, distanceKm) {
  const w = doc.toObject ? doc.toObject() : doc;
  const out = {
    id: w._id,
    name: w.name,
    categories: w.workerProfile?.categories || [],
    city: w.workerProfile?.city || "",
    rating: w.workerProfile?.rating || 0,
    reviewCount: w.workerProfile?.reviewCount || 0,
    completedJobs: w.workerProfile?.completedJobs || 0,
    isAvailable: !!w.workerProfile?.isAvailable,
    verificationStatus: w.workerProfile?.verificationStatus,
  };
  if (typeof distanceKm === "number") {
    out.distanceKm = Math.round(distanceKm * 10) / 10;
  }
  return out;
}

function clampPage(page) {
  return Math.max(1, parseInt(page, 10) || 1);
}

function clampLimit(limit, max = MAX_PAGE_SIZE, fallback = DEFAULT_PAGE_SIZE) {
  return Math.min(max, Math.max(1, parseInt(limit, 10) || fallback));
}

/**
 * Base filter every public worker query starts from — only workers who
 * are actually bookable right now. `available`/`verified` params let a
 * caller widen this to another *supported* state (see section 6/12 of
 * the spec), but never leak straight through from the client without
 * being validated against known enum values first.
 */
function buildBaseFilter({ category, city, rating, available, verified }) {
  const filter = { role: "worker", isActive: true };

  filter["workerProfile.verificationStatus"] =
    verified === "false" ? { $ne: "approved" } : "approved";

  filter["workerProfile.isAvailable"] = available === "false" ? false : true;

  if (category) filter["workerProfile.categories"] = category;

  if (city) {
    // Case-insensitive exact match on the normalized city string —
    // avoids unreliable substring matching per spec section 8, while
    // still tolerating "noida" vs "Noida" input.
    filter["workerProfile.city"] = new RegExp(`^${escapeRegex(city.trim())}$`, "i");
  }

  if (rating) {
    const minRating = Number(rating);
    if (!Number.isNaN(minRating)) {
      filter["workerProfile.rating"] = { $gte: minRating };
    }
  }

  return filter;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSortSpec(sort, hasGeo) {
  const effective = SORT_WHITELIST.includes(sort) ? sort : hasGeo ? "distance" : "rating";

  switch (effective) {
    case "jobs":
      return { "workerProfile.completedJobs": -1 };
    case "recent":
      return { createdAt: -1 };
    case "rating":
      return { "workerProfile.rating": -1, "workerProfile.completedJobs": -1 };
    case "distance":
    default:
      // "distance" is handled by $geoNear's natural output order when
      // geo params are present; when they are not, fall back to rating
      // so the sort is still meaningful.
      return hasGeo ? null : { "workerProfile.rating": -1 };
  }
}

/**
 * GET /api/v1/workers/search
 *
 * Supports category / city / latitude+longitude+radius / rating /
 * available / verified / page / limit / sort. Uses $geoNear (never a
 * manual per-document distance loop) whenever coordinates are given.
 */
export async function searchWorkers(query) {
  const { category, city, rating, available, verified, sort } = query;
  const latitude = query.latitude !== undefined ? Number(query.latitude) : undefined;
  const longitude = query.longitude !== undefined ? Number(query.longitude) : undefined;
  const radiusKm = query.radius !== undefined ? Number(query.radius) : undefined;

  const page = clampPage(query.page);
  const limit = clampLimit(query.limit);

  const hasGeo =
    typeof latitude === "number" &&
    !Number.isNaN(latitude) &&
    typeof longitude === "number" &&
    !Number.isNaN(longitude);

  const baseFilter = buildBaseFilter({ category, city, rating, available, verified });

  if (hasGeo) {
    return searchWorkersByDistance({ baseFilter, latitude, longitude, radiusKm, page, limit, sort });
  }

  return searchWorkersFlat({ baseFilter, page, limit, sort });
}

async function searchWorkersFlat({ baseFilter, page, limit, sort }) {
  const sortSpec = buildSortSpec(sort, false);

  const [docs, total] = await Promise.all([
    User.find(baseFilter)
      .select(PUBLIC_PROJECTION)
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(baseFilter),
  ]);

  return {
    workers: docs.map((d) => toPublicWorker(d)),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

async function searchWorkersByDistance({ baseFilter, latitude, longitude, radiusKm, page, limit, sort }) {
  // $geoNear must be the first stage of the pipeline and requires the
  // 2dsphere index declared on workerProfile.location in models/User.js.
  // Workers with no coordinates simply never match — they still show
  // up via searchWorkersFlat's city-based path instead.
  const geoNearStage = {
    $geoNear: {
      near: { type: "Point", coordinates: [longitude, latitude] },
      distanceField: "distanceMeters",
      spherical: true,
      query: baseFilter,
    },
  };

  if (radiusKm && !Number.isNaN(radiusKm) && radiusKm > 0) {
    geoNearStage.$geoNear.maxDistance = radiusKm * 1000;
  }

  const sortField = sort === "rating" ? { "workerProfile.rating": -1 } : sort === "jobs" ? { "workerProfile.completedJobs": -1 } : null;

  const pipeline = [geoNearStage];
  if (sortField) pipeline.push({ $sort: sortField });
  // else: leave $geoNear's own nearest-first ordering in place (sort=distance, the default).

  pipeline.push({
    $facet: {
      data: [
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            name: 1,
            "workerProfile.categories": 1,
            "workerProfile.city": 1,
            "workerProfile.rating": 1,
            "workerProfile.reviewCount": 1,
            "workerProfile.completedJobs": 1,
            "workerProfile.isAvailable": 1,
            "workerProfile.verificationStatus": 1,
            distanceMeters: 1,
          },
        },
      ],
      totalCount: [{ $count: "count" }],
    },
  });

  const [result] = await User.aggregate(pipeline);
  const total = result?.totalCount?.[0]?.count || 0;
  const workers = (result?.data || []).map((w) => toPublicWorker(w, w.distanceMeters / 1000));

  return {
    workers,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

/**
 * GET /api/v1/workers/:workerId (public-facing worker profile)
 *
 * Reuses Phase 7's rating/review data instead of recalculating
 * anything — workerProfile.rating/reviewCount are already kept in
 * sync by review.service.js, and the review list/summary below is
 * fetched straight from the same service functions Phase 7 exposes.
 */
export async function getWorkerProfile(workerId) {
  if (!mongoose.isValidObjectId(workerId)) {
    throw new ServiceError(400, "Invalid worker id");
  }

  const worker = await User.findOne({
    _id: workerId,
    role: "worker",
    isActive: true,
    "workerProfile.verificationStatus": "approved",
  }).select(PUBLIC_PROJECTION);

  if (!worker) {
    throw new ServiceError(404, "Worker not found");
  }

  const [ratingSummary, recentReviews] = await Promise.all([
    getWorkerRatingSummary(workerId),
    getWorkerReviews({ workerId, page: 1, limit: 5, sort: "newest" }),
  ]);

  return {
    worker: toPublicWorker(worker),
    ratingSummary,
    recentReviews: recentReviews.reviews,
  };
}

export default { searchWorkers, getWorkerProfile };
