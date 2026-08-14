import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { getMyEarnings, getMyEarningsHistory } from "../controllers/earnings.controller.js";

/**
 * ============================================================
 * EARNINGS ROUTES — PHASE 5B-2
 * ============================================================
 * Worker-only. No public access, no admin access here (admin/super_admin
 * financial views are Phase 5B-4) — every route requires protect +
 * authorize("worker").
 * ============================================================
 */

const router = Router();

router.get("/me", protect, authorize("worker"), getMyEarnings);
router.get("/history", protect, authorize("worker"), getMyEarningsHistory);

export default router;
