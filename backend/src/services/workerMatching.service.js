import User from "../models/User.js";

/**
 * ============================================================
 * SMART WORKER MATCHING SERVICE
 * ============================================================
 *
 * Ranking priority (spec section 22), in order:
 *   1. Verified worker      — hard filter, not a score component
 *   2. Available worker     — hard filter, not a score component
 *   3. Matching category    — hard filter, not a score component
 *   4. Distance              \
 *   5. Rating                 } soft-ranked, in this priority order
 *   6. Completed jobs        /
 *
 * A 4.9-star worker 40km away should not automatically beat a
 * 4.7-star worker 3km away — distance is weighted more heavily than
 * rating for exactly that reason. The score is intentionally simple
 * and explainable (no ML/recommendation model — see spec section 23)
 * and is never returned to the client, only used to order results.
 * ============================================================
 */

const DEFAULT_MATCH_LIMIT = 10;
const MAX_MATCH_LIMIT = 20;

// Distance is the dominant signal: every extra km costs more than a
// full star of rating would gain back, so a nearby-but-slightly-lower
// rated worker still wins over a distant top-rated one.
const WEIGHT_DISTANCE_PER_KM = -3;
const WEIGHT_RATING = 10; // per star, 0-5
const WEIGHT_COMPLETED_JOBS = 0.05; // small, diminishing-style nudge

function hardEligibilityFilter({ category, city }) {
  const filter = {
    role: "worker",
    isActive: true,
    "workerProfile.verificationStatus": "approved",
    "workerProfile.isAvailable": true,
  };
  if (category) filter["workerProfile.categories"] = category;
  if (city) {
    filter["workerProfile.city"] = new RegExp(`^${city.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  }
  return filter;
}

function scoreWorker({ rating = 0, completedJobs = 0, distanceKm }) {
  let score = rating * WEIGHT_RATING + Math.min(completedJobs, 200) * WEIGHT_COMPLETED_JOBS;
  if (typeof distanceKm === "number") {
    score += distanceKm * WEIGHT_DISTANCE_PER_KM;
  }
  return score;
}

/**
 * findMatchingWorkers — the single ranking function every "smart
 * suggestion" surface (customer smart-match, admin booking assignment)
 * goes through, so ranking logic lives in exactly one place.
 *
 * Distance-aware when latitude/longitude are supplied (uses $geoNear,
 * never a manual per-document distance loop); otherwise falls back to
 * category/city + rating/completedJobs ranking only.
 */
export async function findMatchingWorkers({ category, city, latitude, longitude, radius, limit }) {
  const safeLimit = Math.min(MAX_MATCH_LIMIT, Math.max(1, parseInt(limit, 10) || DEFAULT_MATCH_LIMIT));
  const filter = hardEligibilityFilter({ category, city });

  const lat = latitude !== undefined ? Number(latitude) : undefined;
  const lng = longitude !== undefined ? Number(longitude) : undefined;
  const hasGeo = typeof lat === "number" && !Number.isNaN(lat) && typeof lng === "number" && !Number.isNaN(lng);

  let candidates;

  if (hasGeo) {
    const geoNearStage = {
      $geoNear: {
        near: { type: "Point", coordinates: [lng, lat] },
        distanceField: "distanceMeters",
        spherical: true,
        query: filter,
      },
    };
    const radiusKm = radius !== undefined ? Number(radius) : undefined;
    if (radiusKm && !Number.isNaN(radiusKm) && radiusKm > 0) {
      geoNearStage.$geoNear.maxDistance = radiusKm * 1000;
    }

    // Pull a generous candidate pool (capped) before scoring in Node —
    // ranking math needs all the candidates in front of it at once,
    // but we never load the *entire* worker table, only a bounded
    // pool already narrowed by the hard filter + $geoNear distance cap.
    candidates = await User.aggregate([
      geoNearStage,
      { $limit: 200 },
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
    ]);
  } else {
    candidates = await User.find(filter)
      .select(
        "name workerProfile.categories workerProfile.city workerProfile.rating " +
          "workerProfile.reviewCount workerProfile.completedJobs workerProfile.isAvailable " +
          "workerProfile.verificationStatus"
      )
      .limit(200)
      .lean();
  }

  const ranked = candidates
    .map((w) => {
      const distanceKm = typeof w.distanceMeters === "number" ? w.distanceMeters / 1000 : undefined;
      return {
        id: w._id,
        name: w.name,
        categories: w.workerProfile?.categories || [],
        city: w.workerProfile?.city || "",
        rating: w.workerProfile?.rating || 0,
        reviewCount: w.workerProfile?.reviewCount || 0,
        completedJobs: w.workerProfile?.completedJobs || 0,
        isAvailable: !!w.workerProfile?.isAvailable,
        verificationStatus: w.workerProfile?.verificationStatus,
        distanceKm: typeof distanceKm === "number" ? Math.round(distanceKm * 10) / 10 : undefined,
        _score: scoreWorker({
          rating: w.workerProfile?.rating || 0,
          completedJobs: w.workerProfile?.completedJobs || 0,
          distanceKm,
        }),
      };
    })
    .sort((a, b) => b._score - a._score)
    .slice(0, safeLimit)
    .map(({ _score, ...worker }) => worker); // never leak the internal score

  return ranked;
}

export default { findMatchingWorkers };
