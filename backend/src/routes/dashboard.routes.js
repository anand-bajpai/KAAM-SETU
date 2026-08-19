import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import { getDashboard, getDashboardAnalytics, getQueueDiagnostics } from "../controllers/dashboard.controller.js";

/**
 * ============================================================
 * DASHBOARD + ANALYTICS ROUTES — PHASE 9D
 * ============================================================
 * Mounted at /api/v1/admin (see routes/index.js) as:
 *
 *   GET /api/v1/admin/dashboard   — operational KPIs (spec sections 3, 4, 7, 8)
 *   GET /api/v1/admin/analytics   — booking/worker/service/complaint/
 *                                    payment/commission analytics (spec section 22)
 *   GET /api/v1/admin/queues      — PHASE 13B-2B: read-only BullMQ queue
 *                                    diagnostics (job counts only)
 *
 * A SINGLE role-based dashboard endpoint (rather than separate
 * /admin/dashboard + /super-admin/dashboard routes) per spec section 8:
 * "If the existing project uses /api/v1/admin/dashboard with role-based
 * behavior: reuse it instead of creating unnecessary duplicate
 * endpoints." super_admin reaches this route exactly like every other
 * "/admin/*" route in this codebase — authorize("admin") always lets
 * super_admin through (see middleware/auth.js) — and the service layer
 * (services/dashboard.service.js#getDashboardStats) dispatches on
 * req.user.role to decide city-scoped vs global data.
 *
 * Same authorization shape already proven in
 * routes/financialReport.routes.js: protect (401 unauthenticated) +
 * authorize("admin") (403 for worker/user) + requirePermission
 * ("view_dashboard") (403 for an admin who hasn't been granted this
 * specific permission; super_admin always has every permission — see
 * User.hasPermission()).
 *
 * Every route here is read-only (GET) — the dashboard never mutates
 * anything (spec sections 19, 37).
 * ============================================================
 */

const router = Router();

router.use(protect, authorize("admin"), requirePermission("view_dashboard"));

router.get("/dashboard", getDashboard);
router.get("/analytics", getDashboardAnalytics);

// PHASE 13B-2B — GET /api/v1/admin/queues: read-only BullMQ queue
// diagnostics (job counts only, never payloads). Same admin gate as
// every route on this router — see dashboard.controller.js#getQueueDiagnostics.
router.get("/queues", getQueueDiagnostics);

export default router;
