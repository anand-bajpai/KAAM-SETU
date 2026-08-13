import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  listWorkers,
  listPublicWorkers,
  verifyWorker,
  rejectWorker,
} from "../controllers/worker.controller.js";

const router = Router();

// Public — customers browsing verified workers (no login needed)
router.get("/public", listPublicWorkers);

// Admin / super_admin only
router.get("/", protect, authorize("admin"), listWorkers);
router.patch("/:id/verify", protect, authorize("admin"), verifyWorker);
router.patch("/:id/reject", protect, authorize("admin"), rejectWorker);

export default router;
