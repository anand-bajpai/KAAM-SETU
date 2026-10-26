import * as reviewService from "../services/review.service.js";

/**
 * Every handler below just parses the request, calls the service, and
 * maps a thrown ServiceError to its `.status`. All eligibility/ownership/
 * moderation-scope logic lives in services/review.service.js — this file
 * intentionally stays thin.
 */
function handleServiceError(error, next) {
  if (error instanceof reviewService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * POST /api/v1/reviews
 * User only (enforced by route-level authorize("user") — a worker
 * account can never reach this handler). `worker` is derived from the
 * booking server-side; the client only ever supplies bookingId/rating/comment.
 */
export async function createReview(req, res, next) {
  try {
    const { bookingId, rating, comment } = req.body;

    const review = await reviewService.createReview({
      actingUser: req.user,
      bookingId,
      rating: Number(rating),
      comment,
    });

    res.status(201).json({ success: true, review });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/reviews/worker/:workerId
 * Public — shown on a worker's profile page. Paginated + sortable
 * (newest/highest/lowest), capped at 50 per page.
 */
export async function getWorkerReviews(req, res, next) {
  try {
    const { page, limit, sort } = req.query;
    const result = await reviewService.getWorkerReviews({
      workerId: req.params.workerId,
      page,
      limit,
      sort,
    });

    res.status(200).json({ success: true, ...result });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/reviews/worker/:workerId/summary
 * Public — average rating, review count, and 1-5 star distribution.
 */
export async function getWorkerRatingSummary(req, res, next) {
  try {
    const summary = await reviewService.getWorkerRatingSummary(req.params.workerId);
    res.status(200).json({ success: true, summary });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/reviews/me
 * Authenticated user only. Always scoped to req.user._id — there is no
 * route parameter or query string that can target another user's reviews.
 */
export async function getMyReviews(req, res, next) {
  try {
    const { page, limit } = req.query;
    const result = await reviewService.getMyReviews({ userId: req.user._id, page, limit });
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/reviews/:reviewId
 * Owner-only. Only rating/comment may change.
 */
export async function updateReview(req, res, next) {
  try {
    const { rating, comment } = req.body;
    const review = await reviewService.updateReview({
      actingUser: req.user,
      reviewId: req.params.reviewId,
      rating: rating !== undefined ? Number(rating) : undefined,
      comment,
    });

    res.status(200).json({ success: true, review });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/reviews/:reviewId/moderate
 * admin/super_admin only (route-level authorize). Admin scope (managed
 * cities) is enforced inside the service against the reviewed worker's city.
 */
export async function moderateReview(req, res, next) {
  try {
    const { action } = req.body; // "hide" | "restore"
    const review = await reviewService.moderateReview({
      actingUser: req.user,
      reviewId: req.params.reviewId,
      action,
    });

    res.status(200).json({ success: true, review });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/** GET /api/v1/reviews/recent — public. Latest written reviews for the customer app. */
export async function getRecentReviews(req, res, next) {
  try {
    const reviews = await reviewService.getRecentReviews({ limit: req.query.limit });
    res.status(200).json({ success: true, reviews });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
