import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { loginLimiter, registerLimiter, otpRequestLimiter, otpVerifyLimiter } from "../middleware/rateLimiters.js";
import {
  register,
  registerWorker,
  login,
  getMe,
  createStaff,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
} from "../controllers/auth.controller.js";

const router = Router();

// Public — rate-limited (spec section 29): registration counts every
// successful account created (that IS the abuse vector), login only
// counts failed attempts (brute-force is the abuse vector there).
router.post("/register", registerLimiter, register); // customers
router.post("/register-worker", registerLimiter, registerWorker); // service providers
router.post("/login", loginLimiter, login); // any role

// PHASE 10B — email verification / password reset. otpRequestLimiter
// guards the two "send me a new secret" endpoints (spec section 10: 3
// requests / 10 min / IP); otpVerifyLimiter guards the two "consume a
// secret" endpoints as defense-in-depth alongside the DB-tracked
// otpAttempts field (see middleware/rateLimiters.js for the split).
router.post("/verify-email", otpVerifyLimiter, verifyEmail);
router.post("/resend-verification", otpRequestLimiter, resendVerification);
router.post("/forgot-password", otpRequestLimiter, forgotPassword);
router.post("/reset-password", otpVerifyLimiter, resetPassword);

// Authenticated
router.get("/me", protect, getMe);
router.post("/change-password", protect, changePassword);

// Admin / super_admin only — creates "worker", "user", or (super_admin-only) "admin" accounts
router.post("/staff", protect, authorize("admin"), createStaff);

export default router;
