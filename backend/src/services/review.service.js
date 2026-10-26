import mongoose from "mongoose";
import Review from "../models/Review.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import { canManageCity } from "../utils/scope.js";
import { sendNotification } from "./notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * REVIEW SERVICE
 * ============================================================
 *
 * All review business logic lives here — controllers/review.controller.js
 * stays a thin HTTP-shaped wrapper around these functions, same split as
 * services/notification.service.js and services/settlement.service.js.
 *
 * A small, typed error (`ServiceError`) is thrown for anything that
 * should map to a specific HTTP status other than 500 — the controller
 * reads `error.status` and responds accordingly, so this file never
 * touches `res` directly.
 * ============================================================
 */

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const MAX_COMMENT_LENGTH = 1000;
const SORT_OPTIONS = {
  newest: { createdAt: -1 },
  highest: { rating: -1, createdAt: -1 },
  lowest: { rating: 1, createdAt: -1 },
};

function notifyWorkerOfReview(payload) {
  sendNotification(payload).catch((error) => {
    logger.error("Notification delivery failed", { event: SOCKET_EVENTS.REVIEW_RECEIVED, error: error.message });
  });
}

/**
 * Recomputes a worker's average rating + review count from ONLY their
 * currently-visible reviews and writes both to workerProfile in one
 * update. Called after create/update/moderate — never incremented
 * blindly (see Phase 7 spec section 34/9) — the Review collection
 * (filtered to isVisible) is always the source of truth.
 */
export async function recalculateWorkerRating(workerId) {
  const [result] = await Review.aggregate([
    { $match: { worker: new mongoose.Types.ObjectId(workerId), isVisible: true } },
    { $group: { _id: "$worker", avgRating: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  const avgRating = result?.avgRating || 0;
  const reviewCount = result?.count || 0;

  // updateOne: a single conditional-free write that does not return the document (no projection needed).
  await User.updateOne(
    { _id: workerId },
    {
      $set: {
        "workerProfile.rating": Math.round(avgRating * 10) / 10,
        "workerProfile.reviewCount": reviewCount,
      },
    }
  );
}

/**
 * POST /reviews
 * Eligibility (all server-verified, nothing trusted from the client
 * beyond bookingId/rating/comment):
 *   - booking exists
 *   - booking.user === the calling user (never a client-supplied userId)
 *   - booking.status === "completed"
 *   - booking has an assigned worker
 *   - booking has not already been reviewed
 *
 * `worker` is always taken from booking.worker — a client can never
 * supply a workerId directly.
 */
export async function createReview({ actingUser, bookingId, rating, comment }) {
  if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
    throw new ServiceError(400, "A valid bookingId is required");
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ServiceError(400, "rating must be an integer between 1 and 5");
  }
  if (comment && comment.length > MAX_COMMENT_LENGTH) {
    throw new ServiceError(400, `comment must be at most ${MAX_COMMENT_LENGTH} characters`);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new ServiceError(404, "Booking not found");
  }

  // Ownership check happens on the already-loaded booking (not baked
  // into the initial query filter) specifically so a mismatch reports
  // 403 ("this isn't your booking") rather than a generic 404 that
  // would also fire for a nonexistent booking — matches Phase 7 spec's
  // explicit test: "User A reviews Worker B via Booking belonging to
  // User C" -> 403.
  if (booking.user.toString() !== actingUser._id.toString()) {
    throw new ServiceError(403, "This booking does not belong to you");
  }

  if (booking.status !== "completed") {
    throw new ServiceError(400, "You can only review a completed booking");
  }

  if (!booking.worker) {
    throw new ServiceError(404, "This booking has no assigned worker");
  }

  const existing = await Review.findOne({ booking: bookingId });
  if (existing) {
    throw new ServiceError(409, "This booking has already been reviewed");
  }

  const review = await Review.create({
    booking: bookingId,
    user: actingUser._id,
    worker: booking.worker,
    rating,
    comment: comment || "",
  });

  // The review is the primary write and it is already saved. The worker's rating is a derived
  // value that the next review or moderation recalculates, so a failure here is logged, not
  // shown to the customer as a failed review (Phase 4: a saved review was reported as an error).
  try {
    await recalculateWorkerRating(booking.worker);
  } catch (error) {
    logger.error("Worker rating recalculation failed after review was saved", {
      service: "review",
      workerId: String(booking.worker),
      reviewId: String(review._id),
      error: error.message,
    });
  }

  // Fire-and-forget, after the review + rating write have both
  // committed — a notification failure must never fail the review
  // submission itself (same pattern as booking/payment/worker events).
  notifyWorkerOfReview({
    recipientId: booking.worker,
    room: ROOMS.user(booking.worker.toString()),
    event: SOCKET_EVENTS.REVIEW_RECEIVED,
    type: NOTIFICATION_TYPES.REVIEW_RECEIVED,
    title: "New review received",
    message: `A customer rated your service ${rating} star${rating === 1 ? "" : "s"}.`,
    data: { bookingId: booking._id, reviewId: review._id, rating },
  });

  return review;
}

/**
 * GET /reviews/worker/:workerId — public listing, paginated + sorted.
 * Only isVisible reviews are ever returned here. Reviewer identity is
 * limited to `name` (populate select) — never email/phone/password.
 */
export async function getWorkerReviews({ workerId, page = 1, limit = 10, sort = "newest" }) {
  if (!mongoose.isValidObjectId(workerId)) {
    throw new ServiceError(404, "Worker not found");
  }

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const sortSpec = SORT_OPTIONS[sort] || SORT_OPTIONS.newest;

  const filter = { worker: workerId, isVisible: true };

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("user", "name")
      .select("rating comment createdAt user")
      .sort(sortSpec)
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 0,
    },
  };
}

/**
 * GET /reviews/worker/:workerId/summary — average rating, review count,
 * and star distribution, computed entirely in MongoDB (one aggregation,
 * no downloading every review into Node just to count it in JS).
 */
export async function getWorkerRatingSummary(workerId) {
  if (!mongoose.isValidObjectId(workerId)) {
    throw new ServiceError(404, "Worker not found");
  }

  const [result] = await Review.aggregate([
    { $match: { worker: new mongoose.Types.ObjectId(workerId), isVisible: true } },
    {
      $group: {
        _id: "$worker",
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
        five: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
        four: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
        three: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
        two: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
        one: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
      },
    },
  ]);

  return {
    averageRating: result ? Math.round(result.averageRating * 10) / 10 : 0,
    reviewCount: result?.reviewCount || 0,
    distribution: {
      5: result?.five || 0,
      4: result?.four || 0,
      3: result?.three || 0,
      2: result?.two || 0,
      1: result?.one || 0,
    },
  };
}

/**
 * GET /reviews/me — the caller's own review history. Scoped to
 * req.user._id inside the controller/here, never to a client-supplied
 * userId — there is no route parameter for this endpoint.
 */
export async function getMyReviews({ userId, page = 1, limit = 10 }) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const filter = { user: userId };

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("worker", "name workerProfile.city")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  return {
    reviews,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 0,
    },
  };
}

/**
 * PATCH /reviews/:reviewId — owner-only edit of rating/comment.
 * user/worker/booking are immutable — the caller can never repoint a
 * review at a different booking or worker.
 */
export async function updateReview({ actingUser, reviewId, rating, comment }) {
  if (!mongoose.isValidObjectId(reviewId)) {
    throw new ServiceError(404, "Review not found");
  }

  const review = await Review.findById(reviewId);
  if (!review) {
    throw new ServiceError(404, "Review not found");
  }
  if (review.user.toString() !== actingUser._id.toString()) {
    throw new ServiceError(403, "You can only edit your own review");
  }

  if (rating !== undefined) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new ServiceError(400, "rating must be an integer between 1 and 5");
    }
    review.rating = rating;
  }
  if (comment !== undefined) {
    if (comment && comment.length > MAX_COMMENT_LENGTH) {
      throw new ServiceError(400, `comment must be at most ${MAX_COMMENT_LENGTH} characters`);
    }
    review.comment = comment;
  }

  await review.save();

  if (review.isVisible) {
    await recalculateWorkerRating(review.worker);
  }

  return review;
}

/**
 * PATCH /reviews/:reviewId/moderate — admin/super_admin only. Soft
 * hide/restore (never a hard delete — see Phase 7 spec section 18/19).
 * Admin scope is enforced against the WORKER's city (an admin may only
 * moderate reviews for workers within their managedCities); super_admin
 * always passes (see utils/scope.js canManageCity).
 */
export async function moderateReview({ actingUser, reviewId, action }) {
  if (!["hide", "restore"].includes(action)) {
    throw new ServiceError(400, "action must be 'hide' or 'restore'");
  }
  if (!mongoose.isValidObjectId(reviewId)) {
    throw new ServiceError(404, "Review not found");
  }

  const review = await Review.findById(reviewId).populate("worker", "workerProfile.city");
  if (!review) {
    throw new ServiceError(404, "Review not found");
  }

  const workerCity = review.worker?.workerProfile?.city;
  if (!canManageCity(actingUser, workerCity)) {
    throw new ServiceError(403, "You are not permitted to moderate reviews outside your managed cities");
  }

  review.isVisible = action === "restore";
  await review.save();

  await recalculateWorkerRating(review.worker._id || review.worker);

  return review;
}

/**
 * Latest written reviews across all workers, for the customer app's trust section.
 * Only visible reviews with a comment; the customer appears by first name only.
 */
export async function getRecentReviews({ limit = 5 } = {}) {
  const safeLimit = Math.min(10, Math.max(1, parseInt(limit, 10) || 5));
  const reviews = await Review.find({ isVisible: true, comment: { $exists: true, $ne: "" } })
    .populate("user", "name")
    .populate("worker", "name")
    .select("rating comment createdAt user worker")
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();

  const firstName = (name) => (name || "").trim().split(/\s+/)[0] || "Customer";
  return reviews.map((r) => ({
    id: String(r._id),
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt,
    customerName: firstName(r.user?.name),
    workerName: r.worker?.name || "",
  }));
}

export default {
  createReview,
  getWorkerReviews,
  getRecentReviews,
  getWorkerRatingSummary,
  getMyReviews,
  updateReview,
  moderateReview,
  recalculateWorkerRating,
};
