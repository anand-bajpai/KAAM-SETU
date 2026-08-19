/**
 * ============================================================
 * EMAIL JOB TYPES — PHASE 13B-1
 * ============================================================
 *
 * Single source of truth for which email "types" the background
 * email queue/worker know how to handle — mirrors
 * constants/auditActions.js and constants/socketEvents.js's role as
 * the one place a set of string literals is defined, so
 * controllers/queueService/worker never hand-type these strings.
 *
 * IMPORTANT (spec section 6 / 12 / 13 of this phase): this list is
 * DELIBERATELY limited to the email flows that already exist in this
 * codebase today — src/services/email.service.js currently only
 * exports sendVerificationOtpEmail() and sendPasswordResetEmail(),
 * both called from src/controllers/auth.controller.js. There is no
 * booking-confirmation, booking-status, welcome, or payment-
 * confirmation email anywhere in this project yet (verified by
 * grepping every controller/service for email.service usage before
 * writing this phase) — so none of those are added here. Adding a
 * job type with no corresponding real workflow would violate "do not
 * invent new business workflows." A future phase can extend this
 * enum + the worker's switch statement together, once (and only
 * once) the underlying email actually exists.
 * ============================================================
 */

export const EMAIL_JOB_TYPES = Object.freeze({
  VERIFICATION_OTP: "email_verification_otp",
  PASSWORD_RESET: "password_reset",
});

export const EMAIL_JOB_TYPE_VALUES = Object.freeze(Object.values(EMAIL_JOB_TYPES));

export default EMAIL_JOB_TYPES;
