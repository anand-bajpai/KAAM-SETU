import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import { getBookingMatchingWorkers } from "../controllers/booking.controller.js";
import {
  listAdminBookings,
  getAdminBookingById,
  assignWorker,
  cancelAdminBooking,
} from "../controllers/adminBooking.controller.js";

/**
 * PHASE 8 (matching-workers) + PHASE 9B (everything else) — separate
 * tiny router (rather than folding into booking.routes.js, which is
 * mounted at "/bookings") because the spec's path lives under
 * "/admin/bookings" — the same "/admin/*" mounting convention
 * routes/index.js already uses for financialReport.routes.js
 * ("/admin/financial").
 *
 * Every route here requires: authenticated (protect) + role
 * admin/super_admin (authorize — super_admin always passes regardless
 * of the listed roles) + the "manage_bookings" permission
 * (requirePermission — super_admin bypasses this too, see
 * User.hasPermission). Applied once at the router level below rather
 * than repeated per-route.
 */
const router = Router();

router.use(protect, authorize("admin"), requirePermission("manage_bookings"));

// Specific/static paths before ":bookingId" wouldn't normally collide
// here (there are none at this router's root), but keeping the more
// specific ":bookingId/..." routes grouped together for readability.

// PHASE 9B — list + detail + matching + assign/reassign + cancel.
router.get("/", listAdminBookings);
router.get("/:bookingId", getAdminBookingById);
router.get("/:bookingId/matching-workers", getBookingMatchingWorkers); // PHASE 8, reused as-is
router.patch("/:bookingId/assign-worker", assignWorker);
router.patch("/:bookingId/cancel", cancelAdminBooking);

export default router;
