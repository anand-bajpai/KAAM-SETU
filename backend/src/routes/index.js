import { Router } from "express";
import authRoutes from "./auth.routes.js";
import workerRoutes from "./worker.routes.js";
import bookingRoutes from "./booking.routes.js";
import reviewRoutes from "./review.routes.js";
import notificationRoutes from "./notification.routes.js";
import paymentRoutes from "./payment.routes.js";
import earningsRoutes from "./earnings.routes.js";
import settlementRoutes from "./settlement.routes.js";
import financialReportRoutes from "./financialReport.routes.js";
import adminBookingRoutes from "./adminBooking.routes.js";
import categoryRoutes from "./category.routes.js";
import adminCategoryRoutes from "./adminCategory.routes.js";
import serviceRoutes from "./service.routes.js";
import adminServiceRoutes from "./adminService.routes.js";
import complaintRoutes from "./complaint.routes.js";
import adminComplaintRoutes from "./adminComplaint.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import adminAuditLogRoutes from "./adminAuditLog.routes.js";
import healthRoutes from "./healthRoutes.js";
import workPostRoutes from "./workPost.routes.js";

const router = Router();

/**
 * Health/info root for the API. Future route modules
 * (workers, bookings, categories, reviews...) should be
 * created under src/routes and mounted here, e.g.:
 *
 *   import workerRoutes from "./worker.routes.js";
 *   router.use("/workers", workerRoutes);
router.use("/work-posts", workPostRoutes);
 */
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "KaamSetu API v1 is running",
  });
});

router.use("/auth", authRoutes);
router.use("/workers", workerRoutes);
router.use("/bookings", bookingRoutes);
router.use("/reviews", reviewRoutes);
router.use("/notifications", notificationRoutes);
router.use("/payments", paymentRoutes);
router.use("/earnings", earningsRoutes);
router.use("/settlements", settlementRoutes);
router.use("/admin/financial", financialReportRoutes);
router.use("/admin/bookings", adminBookingRoutes);

// PHASE 9A — service + category management. Public read-only routes at
// "/categories" / "/services"; admin CRUD mounted separately at
// "/admin/categories" / "/admin/services" (same "/admin/*" convention
// as the routes above).
router.use("/categories", categoryRoutes);
router.use("/admin/categories", adminCategoryRoutes);
router.use("/services", serviceRoutes);
router.use("/admin/services", adminServiceRoutes);

// PHASE 9C — complaint + dispute management. Customer/worker routes at
// "/complaints"; admin routes at "/admin/complaints" (same "/admin/*"
// mounting convention as the routes above).
router.use("/complaints", complaintRoutes);
router.use("/admin/complaints", adminComplaintRoutes);

// PHASE 9D — admin + super admin operational dashboard/analytics.
// Mounted at "/admin" (not "/admin/dashboard") since the module itself
// declares the "/dashboard" and "/analytics" sub-paths — same
// single-role-based-endpoint shape as every other "/admin/*" mount
// above, see routes/dashboard.routes.js for the full rationale.
router.use("/admin", dashboardRoutes);

// PHASE 10C-2 — audit log read API (list + detail). Mounted at
// "/admin/audit-logs" (same "/admin/*" convention as every other
// admin-only route module above).
router.use("/admin/audit-logs", adminAuditLogRoutes);

// PHASE 10D-1 — canonical, versioned liveness/readiness checks at
// /api/v1/health and /api/v1/health/ready. The unversioned GET /health
// in server.js is kept as-is for backwards compatibility; this is the
// one orchestrators/monitors should be pointed at going forward.
router.use("/health", healthRoutes);

export default router;
