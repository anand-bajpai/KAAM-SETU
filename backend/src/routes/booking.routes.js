import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  createBooking,
  listMyBookings,
  listAssignedBookings,
  listAllBookings,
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
router.patch("/:id/cancel", protect, authorize("user"), cancelBooking);

// Worker actions (admin/super_admin can also act on behalf of a worker)
router.get("/assigned", protect, authorize("worker"), listAssignedBookings);
router.patch("/:id/accept", protect, authorize("worker", "admin"), acceptBooking);
router.patch("/:id/reject", protect, authorize("worker", "admin"), rejectBooking);
router.patch("/:id/start", protect, authorize("worker", "admin"), startBooking);
router.patch("/:id/complete", protect, authorize("worker", "admin"), completeBooking);

// Admin/super_admin oversight
router.get("/", protect, authorize("admin"), listAllBookings);

export default router;
