import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import { uploadWorkMedia } from "../middleware/upload.js";
import {
  createWorkPost,
  listMyWorkPosts,
  deleteMyWorkPost,
  listWorkerWorkPosts,
  listWorkPostFeed,
  listPendingWorkPosts,
  approveWorkPost,
  rejectWorkPost,
} from "../controllers/workPost.controller.js";

const router = Router();

// Public: the customer feed of approved work. No account needed to browse.
router.get("/feed", listWorkPostFeed);

// Public: approved work of an approved worker. Customers can browse without an account.
router.get("/worker/:workerId", listWorkerWorkPosts);

// Worker
router.post("/", protect, authorize("worker"), uploadWorkMedia, createWorkPost);
router.get("/mine", protect, authorize("worker"), listMyWorkPosts);
router.delete("/:id", protect, authorize("worker"), deleteMyWorkPost);

// Admin review (city-scoped in the controller). Same permission as worker verification.
router.get("/pending", protect, authorize("admin"), requirePermission("verify_workers"), listPendingWorkPosts);
router.patch("/:id/approve", protect, authorize("admin"), requirePermission("verify_workers"), approveWorkPost);
router.patch("/:id/reject", protect, authorize("admin"), requirePermission("verify_workers"), rejectWorkPost);

export default router;
