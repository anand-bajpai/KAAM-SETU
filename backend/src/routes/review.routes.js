import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { createReview, listWorkerReviews, listMyReviews } from "../controllers/review.controller.js";

const router = Router();

// Public — anyone browsing a worker's profile
router.get("/worker/:workerId", listWorkerReviews);

// User only
router.post("/", protect, authorize("user"), createReview);
router.get("/my", protect, authorize("user"), listMyReviews);

export default router;
