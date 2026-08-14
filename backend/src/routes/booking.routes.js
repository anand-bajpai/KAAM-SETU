import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  createBooking,
  listEligibleWorkers,
  listMyBookings,
  listAssignedBookings,
  listAllBookings,
  getBookingStats,
  getBookingById,
  acceptBooking,
  rejectBooking,
  startBooking,
  completeBooking,
  cancelBooking,
} from "../controllers/booking.controller.js";

const router = Router();

// Customer (user) actions
router.post("/", protect, authorize("user"), createBooking);
router.get("/my", protect, authorize("user"), listMyBookings);
// Lets a customer preview/choose an eligible worker before booking, and
// backs the auto-matching fallback used by createBooking when workerId
// is omitted (see findEligibleWorkers in the controller).
router.get("/eligible-workers", protect, authorize("user"), listEligibleWorkers);
router.patch("/:id/cancel", protect, authorize("user"), cancelBooking);

// Worker actions (admin/super_admin can also act on behalf of a worker)
// NOTE: "/assigned" is this project's existing equivalent of "GET
// /bookings/worker" from the spec — kept as-is rather than duplicated.
router.get("/assigned", protect, authorize("worker"), listAssignedBookings);
router.patch("/:id/accept", protect, authorize("worker", "admin"), acceptBooking);
router.patch("/:id/reject", protect, authorize("worker", "admin"), rejectBooking);
router.patch("/:id/start", protect, authorize("worker", "admin"), startBooking);
router.patch("/:id/complete", protect, authorize("worker", "admin"), completeBooking);

// Admin/super_admin oversight — specific paths declared BEFORE "/:id"
// below, since Express would otherwise match "stats" as an :id value.
router.get("/stats", protect, authorize("admin"), requirePermission("manage_bookings"), getBookingStats);
router.get("/", protect, authorize("admin"), requirePermission("manage_bookings"), listAllBookings);

// Booking details — every role, authorization enforced inside the
// controller (own booking / assigned job / city scope / all, per role).
router.get("/:id", protect, getBookingById);

export default router;
