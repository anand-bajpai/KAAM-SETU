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

const router = Router();

/**
 * Health/info root for the API. Future route modules
 * (workers, bookings, categories, reviews...) should be
 * created under src/routes and mounted here, e.g.:
 *
 *   import workerRoutes from "./worker.routes.js";
 *   router.use("/workers", workerRoutes);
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

export default router;
