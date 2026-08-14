import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  getOverview,
  getRevenueTrendReport,
  getRevenueByCityReport,
  getRevenueByCategoryReport,
  getWorkerSummary,
  getPaymentMethodSummaryReport,
} from "../controllers/financialReport.controller.js";

/**
 * ============================================================
 * FINANCIAL REPORT ROUTES — PHASE 5B-4
 * ============================================================
 * Mounted at /api/v1/admin/financial (see routes/index.js) to match
 * the exact endpoint paths the spec calls for.
 *
 * Admin / super_admin only — same authorization shape already proven
 * in routes/settlement.routes.js: protect (401 unauthenticated) +
 * authorize("admin") (403 for worker/user; super_admin always passes)
 * + requirePermission("view_financial_reports") (403 for an admin who
 * hasn't been granted this specific permission; super_admin always
 * has every permission — see User.hasPermission()).
 *
 * Every route here is read-only (GET) — reports never mutate Payment,
 * CommissionSettlement, or anything else (spec sections 25/26).
 * ============================================================
 */

const router = Router();

router.use(protect, authorize("admin"), requirePermission("view_financial_reports"));

router.get("/overview", getOverview);
router.get("/revenue-trend", getRevenueTrendReport);
router.get("/by-city", getRevenueByCityReport);
router.get("/by-category", getRevenueByCategoryReport);
router.get("/workers", getWorkerSummary);
router.get("/payment-methods", getPaymentMethodSummaryReport);

export default router;
