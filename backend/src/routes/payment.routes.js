import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  createPayment,
  verifyPayment,
  razorpayWebhook,
  markCashCollected,
  listMyPayments,
  getPaymentById,
  getPaymentsForBooking,
} from "../controllers/payment.controller.js";

const router = Router();

// Razorpay calls this directly (no user session) — authenticated by
// webhook signature instead of a JWT (see payment.controller.js).
// Declared before the `protect`-guarded routes below purely for
// readability; Express doesn't care about ordering across different paths.
router.post("/webhook", razorpayWebhook);

// Customer (user) actions
router.post("/create-order", protect, authorize("user"), createPayment);
router.post("/verify", protect, authorize("user"), verifyPayment);
router.get("/my", protect, authorize("user", "worker"), listMyPayments);

// Worker actions
router.patch("/:paymentId/cash-collected", protect, authorize("worker"), markCashCollected);

// Shared reads — authorization enforced inside each controller (own
// payment / assigned booking / city-scoped admin / super_admin).
router.get("/booking/:bookingId", protect, getPaymentsForBooking);
router.get("/:id", protect, getPaymentById);

export default router;
