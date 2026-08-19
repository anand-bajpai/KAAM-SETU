import { getDashboardStats, getAnalytics, DashboardError } from "../services/dashboard.service.js";
import { getAllQueueStats } from "../services/queueMonitor.service.js";

/**
 * ============================================================
 * DASHBOARD CONTROLLER — PHASE 9D
 * ============================================================
 *
 * Thin HTTP layer only (spec sections 32, 37) — every handler parses
 * query params, delegates to services/dashboard.service.js, and shapes
 * the response using the project's existing convention
 * ({ success, ...data } / { success: false, message }), same as
 * controllers/financialReport.controller.js.
 *
 * Role/permission are enforced entirely at the route level (protect +
 * authorize("admin") + requirePermission("view_dashboard"), with
 * super_admin always passing both) — see routes/dashboard.routes.js.
 * City scope + admin-vs-super_admin behavior is decided inside the
 * service layer from req.user (spec sections 5, 8, 36).
 * ============================================================
 */

function handleError(error, res, next) {
  if (error instanceof DashboardError) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message });
  }
  next(error);
}

// GET /api/v1/admin/dashboard
// Role-based: admin gets city-scoped KPIs, super_admin gets global KPIs
// (spec sections 3, 4, 7, 8) — same single-endpoint-with-role-based-
// behavior shape the spec explicitly asks for.
export async function getDashboard(req, res, next) {
  try {
    const stats = await getDashboardStats(req.user);
    res.status(200).json({ success: true, stats });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/analytics?range=7d|30d&from=&to=
// One aggregated analytics response (spec section 22) rather than
// several narrow endpoints. Super admin responses additionally include
// city-level breakdowns (spec section 23) — decided in the service.
export async function getDashboardAnalytics(req, res, next) {
  try {
    const { range, from, to } = req.query;
    const analytics = await getAnalytics(req.user, { range, from, to });
    res.status(200).json({ success: true, analytics });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/queues — PHASE 13B-2B
// Read-only BullMQ job-count diagnostics (waiting/active/completed/
// failed/delayed) for the email/notification/cleanup queues, plus the
// cleanup worker's running state. Reuses this router's existing
// protect + authorize("admin") + requirePermission("view_dashboard")
// gate (see routes/dashboard.routes.js) rather than inventing a new
// permission or a separate queue-management endpoint (spec section
// 13: "do NOT create a public queue-management endpoint... a safe
// diagnostic/health mechanism is sufficient"). Never exposes job
// payloads or any credential — see services/queueMonitor.service.js.
export async function getQueueDiagnostics(req, res, next) {
  try {
    const queues = await getAllQueueStats();
    res.status(200).json({ success: true, queues });
  } catch (error) {
    next(error);
  }
}

export default { getDashboard, getDashboardAnalytics, getQueueDiagnostics };
