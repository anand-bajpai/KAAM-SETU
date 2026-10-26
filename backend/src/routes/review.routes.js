import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  createReview,
  getWorkerReviews,
  getWorkerRatingSummary,
  getRecentReviews,
  getMyReviews,
  updateReview,
  moderateReview,
} from "../controllers/review.controller.js";

const router = Router();

// Public — anyone browsing a worker's profile. Registered before the
// authenticated "/me" so a public GET is never accidentally caught by
// an auth-requiring route.
// Public — latest written reviews for the customer app's trust section.
router.get("/recent", getRecentReviews);
router.get("/worker/:workerId/summary", getWorkerRatingSummary);
router.get("/worker/:workerId", getWorkerReviews);

// Authenticated user only
router.post("/", protect, authorize("user"), createReview);
router.get("/me", protect, authorize("user"), getMyReviews);
// Legacy alias — kept so the existing frontend (services/reviewService.js,
// which currently calls "/reviews/my") doesn't break; both point at the
// exact same handler.
router.get("/my", protect, authorize("user"), getMyReviews);
router.patch("/:reviewId", protect, authorize("user"), updateReview);

// Admin/super_admin moderation — scope (managed cities) enforced inside
// the service against the reviewed worker's city.
router.patch("/:reviewId/moderate", protect, authorize("admin", "super_admin"), moderateReview);

export default router;
