import { getGoogleClientId } from "../config/google.js";
import { isSmsConfigured } from "../services/sms.service.js";
import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { uploadSinglePhoto } from "../middleware/upload.js";
import { refreshLimiter, loginLimiter, registerLimiter, otpRequestLimiter, otpVerifyLimiter } from "../middleware/rateLimiters.js";
import {
  register,
  registerWorker,
  login,
  googleAuth,
  getMe,
  createStaff,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
  updateProfile,
  uploadProfilePhoto,
  removeProfilePhoto,
  refresh,
  logout,
  logoutAll,
  requestPhoneOtp,
  requestGoogleOtp,
  resendLoginOtp,
  verifyLoginOtp,
} from "../controllers/auth.controller.js";

const router = Router();

// The browser needs the same public OAuth client ID that verifies the callback.
// Only return a web client ID, even if the environment variable is set incorrectly.
router.get("/options", (_req, res) => {
  const id = getGoogleClientId();
  const googleClientId = /^[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(id) ? id : "";
  res.json({ phoneOtp: isSmsConfigured(), google: Boolean(googleClientId), googleClientId });
});

// Public — rate-limited (spec section 29): registration counts every
// successful account created (that IS the abuse vector), login only
// counts failed attempts (brute-force is the abuse vector there).
router.post("/register", registerLimiter, register); // customers
router.post("/register-worker", registerLimiter, registerWorker); // service providers
router.post("/login", loginLimiter, login); // any role
router.post("/google", loginLimiter, googleAuth); // Google sign-in / sign-up (customers; workers log in)

// OTP login for customers on the phone app: a code by SMS to a mobile number,
// or a code emailed to a Gmail address after Google confirms it. Requests are
// rate-limited like the other "send me a code" endpoints; verify uses the
// attempt-limited verify limiter, and each code allows OTP_MAX_ATTEMPTS tries.
router.post("/otp/phone", otpRequestLimiter, requestPhoneOtp);
router.post("/otp/google", otpRequestLimiter, requestGoogleOtp);
router.post("/otp/resend", otpRequestLimiter, resendLoginOtp);
router.post("/otp/verify", otpVerifyLimiter, verifyLoginOtp);
router.post("/refresh", refreshLimiter, refresh); // cookie-based silent renewal
router.post("/logout", logout); // idempotent; clears this device's session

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
router.post("/logout-all", protect, logoutAll);

// PHASE 14F — self-service profile management. Every role can update
// its own name/phone here; role/permissions/verification/rating/etc.
// remain untouched by this endpoint no matter what is sent (see
// PROFILE_SELF_EDITABLE_FIELDS in the controller). Workers keep using
// PATCH /workers/me for their richer, worker-specific fields.
router.patch("/profile", protect, updateProfile);
router.post("/profile/photo", protect, uploadSinglePhoto, uploadProfilePhoto);
router.delete("/profile/photo", protect, removeProfilePhoto);

// Admin / super_admin only — creates "worker", "user", or (super_admin-only) "admin" accounts
router.post("/staff", protect, authorize("admin"), createStaff);

export default router;
