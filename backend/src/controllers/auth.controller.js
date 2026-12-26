import crypto from "crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User, { hashPassword } from "../models/User.js";
import OtpChallenge from "../models/OtpChallenge.js";
import { sendLoginOtpSms } from "../services/sms.service.js";
import { sendVerificationOtpEmail } from "../services/email.service.js";
import { notifyAdminsForCity } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES } from "../constants/socketEvents.js";
import { queueEmail } from "../services/queueService.js";
import { EMAIL_JOB_TYPES } from "../constants/emailJobs.js";
import {
  startSession,
  rotateSession,
  revokeSession,
  revokeAllSessions,
  refreshCookieOptions,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  SessionError,
} from "../services/session.service.js";
import { generateOtp, generateRawToken, hashSecret, safeCompareHash, minutesFromNow } from "../utils/tokens.js";
import { logAuditAction } from "../utils/auditLogger.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";
import logger from "../utils/logger.js";
import { normalizePhone, isValidPhone, looksLikeEmail } from "../utils/phone.js";
import cloudinary from "../config/cloudinary.js";
import { verifyGoogleCredential } from "../config/google.js";
import { googleRejectionMessage } from "../utils/googleRejection.js";
import { resolveCategories } from "../services/categoryResolver.service.js";
import { isStrictEmailAddress } from "../utils/emailAddress.js";
import { LOGIN_MAX_FAILURES, LOGIN_LOCK_MINUTES, isLockedOut, lockoutMinutesRemaining } from "../utils/loginLockout.js";

/**
 * ============================================================
 * AUTH CONTROLLER
 * ============================================================
 *
 * Authentication flows:
 *
 * PUBLIC
 * ├── registerUser()
 * ├── registerWorker()
 * └── login()
 *
 * PROTECTED
 * ├── getMe()
 * └── createStaff()
 *
 * Role hierarchy:
 *
 * SUPER_ADMIN
 *      ↓
 * ADMIN
 *      ↓
 * WORKER
 *      ↓
 * USER
 *
 * Important:
 * - user can self-register
 * - worker can self-register
 * - admin can ONLY be created by super_admin
 * - super_admin is NOT created through public API
 * ============================================================
 */

// ============================================================
// JWT CONFIG
// ============================================================

// Access tokens are short-lived; the httpOnly refresh cookie (see
// services/session.service.js) renews them silently.
const JWT_EXPIRES_IN =
  process.env.JWT_EXPIRES_IN || "15m";

// ============================================================
// PHASE 10B — EMAIL VERIFICATION / PASSWORD RESET CONFIG
// ============================================================

const OTP_EXPIRES_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES) || 10; // spec section 8: 5–10 min
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5; // spec section 9
const PASSWORD_RESET_EXPIRES_MINUTES = Number(process.env.PASSWORD_RESET_EXPIRES_MINUTES) || 30; // spec section 11: 15–30 min
// Base URL used to build links in emails (password reset). Falls back to
// CLIENT_URL (the documented CORS/frontend origin) so a deployment that only
// sets CLIENT_URL never emails localhost links. Trailing slash stripped.
const FRONTEND_URL = (
  process.env.FRONTEND_URL ||
  process.env.CLIENT_URL ||
  "http://localhost:5173"
).replace(/\/+$/, "");

// Generic, non-enumerating responses (spec section 24: forgot-password
// and resend-verification must never reveal whether an email exists).
const GENERIC_VERIFICATION_SENT_MESSAGE =
  "If an account exists with this email, a verification code has been sent.";
const GENERIC_RESET_SENT_MESSAGE =
  "If an account exists with this email, a password reset link has been sent.";

/**
 * Generate JWT token.
 *
 * Only put essential information in JWT.
 * Never put password or sensitive profile information.
 */
const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured");
  }

  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      // Millisecond issue time: lets isAccessTokenRevoked() compare against
      // tokensValidAfter without treating a token minted just after a revocation as revoked.
      iatMs: Date.now(),
    },
    process.env.JWT_SECRET,
    {
      expiresIn: JWT_EXPIRES_IN,
    }
  );
};

// ============================================================
// SAFE USER RESPONSE
// ============================================================
//
// Do not manually construct different user objects everywhere.
// This keeps login/register responses consistent.
//
// ============================================================

const getSafeUser = (user) => {
  const userObject = user.toObject
    ? user.toObject()
    : { ...user };

  delete userObject.password;
  delete userObject.__v;

  return userObject;
};

// ============================================================
// SEND AUTH RESPONSE
// ============================================================

const sendAuthResponse = async (
  res,
  statusCode,
  user,
  message,
  extra = {}
) => {
  const token = generateToken(user);
  // Starts a refresh-token session and sets it as an httpOnly cookie.
  // res.req is set by Express, so call sites did not need a new argument.
  const refreshToken = await startSession(user, res.req);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());

  return res.status(statusCode).json({
    success: true,
    message,
    token,
    user: getSafeUser(user),
    ...extra,
  });
};

// ============================================================
// NORMALIZE EMAIL
// ============================================================

const normalizeEmail = (email) => {
  return email.trim().toLowerCase();
};

// ============================================================
// CHECK DUPLICATE EMAIL
// ============================================================

const findExistingUser = async (email) => {
  return User.findOne({
    email: normalizeEmail(email),
  });
};

// ============================================================
// CHECK DUPLICATE PHONE — PHASE 14F
// ============================================================
//
// Phone stays optional (empty string is never treated as a
// duplicate — otherwise every phone-less account would collide with
// every other). excludeUserId lets updateProfile() check "does
// anyone ELSE already have this number" without tripping on the
// user's own unchanged value.
// ============================================================

const findExistingPhone = async (normalizedPhone, excludeUserId = null) => {
  if (!normalizedPhone) return null;
  const query = { phone: normalizedPhone };
  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }
  return User.findOne(query);
};

// ============================================================
// ISSUE EMAIL VERIFICATION OTP — PHASE 10B
// ============================================================
//
// Shared by register(), registerWorker(), and resendVerification().
// Generates a fresh OTP, stores ONLY its hash (never the raw code),
// resets the attempt counter, and queues the email carrying the raw
// OTP.
//
// PHASE 13B-1: the email now goes through queueService.queueEmail()
// instead of calling email.service.js directly — the HTTP request
// (registration/resend) no longer waits on SMTP at all, whether or
// not a background queue is available (see queueService.js's own doc
// comment for the inline-fallback behavior when Redis isn't
// configured). queueEmail() never throws, so — same guarantee as the
// try/catch this replaced — a slow/broken mail provider can never
// turn into a 500 that blocks registration.
// ============================================================

const issueEmailVerificationOtp = async (user) => {
  const rawOtp = generateOtp(6);

  user.otpHash = hashSecret(rawOtp);
  user.otpExpires = minutesFromNow(OTP_EXPIRES_MINUTES);
  user.otpPurpose = "email_verification";
  user.otpAttempts = 0;

  await user.save({ validateBeforeSave: false });

  await queueEmail(EMAIL_JOB_TYPES.VERIFICATION_OTP, {
    userId: user._id,
    otp: rawOtp,
    expiresMinutes: OTP_EXPIRES_MINUTES,
    // One-way hash already computed above — reused only so
    // queueService can build a deterministic job id and dedupe an
    // accidental double-enqueue of this exact OTP. Never the raw
    // secret itself.
    secretHash: user.otpHash,
  });
};

// ============================================================
// PUBLIC USER REGISTRATION
// ============================================================
//
// POST /api/v1/auth/register
//
// Creates ONLY a customer/user account.
//
// role from request body is intentionally ignored.
//
// This prevents:
//
// {
//   role: "admin"
// }
//
// from creating an admin account.
// ============================================================

export const register = async (req, res, next) => {
  try {
    const {
      name,
      email,
      phone,
      password,
    } = req.body;

    // --------------------------------------------------------
    // Validate required fields
    // --------------------------------------------------------

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email and password are required",
      });
    }

    // --------------------------------------------------------
    // Normalize email + phone
    // --------------------------------------------------------

    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(phone);

    if (!isStrictEmailAddress(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    if (!isValidPhone(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number",
      });
    }

    // --------------------------------------------------------
    // Check duplicate email / phone
    // --------------------------------------------------------

    const existingUser =
      await findExistingUser(normalizedEmail);

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists",
      });
    }

    const existingPhoneUser = await findExistingPhone(normalizedPhone);

    if (existingPhoneUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this phone number already exists",
      });
    }

    // --------------------------------------------------------
    // Create USER
    // --------------------------------------------------------

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      password,

      // IMPORTANT:
      // Never take role from public registration.
      role: "user",

      createdBy: null,

      isActive: true,
      isVerified: false,
    });

    // --------------------------------------------------------
    // PHASE 10B — issue email verification OTP
    // --------------------------------------------------------
    //
    // Fire-and-forget the SEND (see issueEmailVerificationOtp), but
    // always await the DB write itself so the OTP is guaranteed to
    // exist before we respond — a slow/unreachable SMTP server must
    // never delay or fail the registration response.
    // --------------------------------------------------------

    await issueEmailVerificationOtp(user);

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return await sendAuthResponse(
      res,
      201,
      user,
      "User registration successful. Please check your email for a verification code."
    );
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// PUBLIC WORKER REGISTRATION
// ============================================================
//
// POST /api/v1/auth/register-worker
//
// Worker creates their own account.
//
// Initial state:
//
// worker
//    ↓
// pending
//    ↓
// admin review
//    ↓
// approved / rejected
//
// ============================================================

export const registerWorker = async (
  req,
  res,
  next
) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      categories,
      skills,
      experience,
      bio,
      city,
      address,
    } = req.body;

    // --------------------------------------------------------
    // Required fields
    // --------------------------------------------------------

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email and password are required",
      });
    }

    // --------------------------------------------------------
    // Worker-specific validation
    // --------------------------------------------------------

    if (
      !city ||
      !Array.isArray(categories) ||
      categories.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "City and at least one service category are required",
      });
    }

    // Canonicalize categories (slug form, validated against the active
    // Category collection) so worker matching by exact string works.
    const categoryResult = await resolveCategories(categories);
    if (!categoryResult.ok) {
      return res.status(400).json({ success: false, message: categoryResult.message });
    }
    const resolvedCategories = categoryResult.categories;

    // --------------------------------------------------------
    // Normalize email + phone
    // --------------------------------------------------------

    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(phone);

    if (!isStrictEmailAddress(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    if (!isValidPhone(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid phone number",
      });
    }

    // --------------------------------------------------------
    // Duplicate email / phone
    // --------------------------------------------------------

    const existingUser =
      await findExistingUser(normalizedEmail);

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists",
      });
    }

    const existingPhoneUser = await findExistingPhone(normalizedPhone);

    if (existingPhoneUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this phone number already exists",
      });
    }

    // --------------------------------------------------------
    // Create WORKER
    // --------------------------------------------------------

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      password,

      role: "worker",

      createdBy: null,

      isActive: true,

      isVerified: false,

      workerProfile: {
        categories: resolvedCategories,

        skills: Array.isArray(skills)
          ? skills.map((item) =>
              String(item).trim()
            )
          : [],

        experience: Number(experience) || 0,

        bio: bio?.trim() || "",

        city: city.trim(),

        address: address?.trim() || "",

        // IMPORTANT:
        // Worker starts as pending.
        verificationStatus: "pending",

        verifiedBy: null,

        verifiedAt: null,

        rejectionReason: "",

        // Pending worker should not accept jobs.
        isAvailable: false,

        rating: 0,

        completedJobs: 0,

        profileImage: "",
      },
    });

    // --------------------------------------------------------
    // Notify admins (real-time) — AFTER the worker account is
    // committed. Fire-and-forget: a notification failure must never
    // fail worker registration itself. Only admins whose managedCities
    // includes this worker's city hear about it; super_admin always does.
    // --------------------------------------------------------

    notifyAdminsForCity({
      city: user.workerProfile.city,
      event: SOCKET_EVENTS.WORKER_VERIFICATION_REQUIRED,
      type: NOTIFICATION_TYPES.WORKER_VERIFICATION_REQUIRED,
      title: "New worker verification required",
      message: `${user.name} registered as a worker in ${user.workerProfile.city}`,
      data: {
        workerId: user._id,
        workerName: user.name,
        city: user.workerProfile.city,
        status: user.workerProfile.verificationStatus,
      },
    }).catch((error) => {
      logger.error("Notification delivery failed", {
        event: SOCKET_EVENTS.WORKER_VERIFICATION_REQUIRED,
        error: error.message,
      });
    });

    // --------------------------------------------------------
    // PHASE 10B — issue email verification OTP
    // --------------------------------------------------------
    //
    // IMPORTANT (spec section 5/19): this is EMAIL verification only.
    // It is completely independent of workerProfile.verificationStatus
    // ("pending" above), which only an admin/super_admin can change.
    // A worker can be emailVerified=true (isVerified) while their
    // professional verificationStatus is still "pending" — that is
    // the expected, valid state, not a bug.
    // --------------------------------------------------------

    await issueEmailVerificationOtp(user);

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return await sendAuthResponse(
      res,
      201,
      user,
      "Worker registration successful. Please check your email for a verification code. Your profile is pending admin verification."
    );
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// PHASE 10C-1 — LOGIN AUDIT HELPER
// ============================================================
//
// Fire-and-forget, same convention as every notifyXEvent() wrapper
// elsewhere in this codebase (see logAuditAction's own docstring for
// why this is safe to not await). `user` may be null (unknown email —
// there is no actor to attribute the attempt to, so it is logged as
// a "system" action instead of inventing a fake user id, per audit
// spec section 6). Never logs the submitted password.
// ============================================================

/**
 * Counts a failed password for this account and locks it at LOGIN_MAX_FAILURES.
 * Both writes are conditional single-document updates, so they are atomic on MongoDB.
 */
async function recordFailedLogin(userId) {
  await User.updateOne({ _id: userId }, { $inc: { failedLoginCount: 1 } });
  await User.updateOne(
    { _id: userId, failedLoginCount: { $gte: LOGIN_MAX_FAILURES } },
    {
      $set: {
        lockedUntil: new Date(Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000),
        failedLoginCount: 0,
      },
    }
  );
}

function auditLoginAttempt(req, { user, success, reason, normalizedEmail }) {
  logAuditAction(req, {
    action: success ? AUDIT_ACTIONS.LOGIN_SUCCESS : AUDIT_ACTIONS.LOGIN_FAILED,
    resourceType: AUDIT_RESOURCE_TYPES.AUTH,
    resourceId: user?._id || null,
    description: success ? "User logged in successfully" : `Login attempt failed: ${reason}`,
    metadata: { email: normalizedEmail, reason: success ? undefined : reason },
    actor: user || null,
  });
}

// ============================================================
// LOGIN
// ============================================================
//
// POST /api/v1/auth/login
//
// One login endpoint for:
//
// user
// worker
// admin
// super_admin
//
// ============================================================

export const login = async (
  req,
  res,
  next
) => {
  try {
    // --------------------------------------------------------
    // PHASE 14F — email OR phone login, one login form/endpoint.
    //
    // `identifier` is the new, preferred field (frontend Login.jsx
    // sends it), but `email` is still accepted on its own so nothing
    // that already calls this endpoint with { email, password }
    // breaks (spec: "Do NOT create a second authentication
    // mechanism" / preserve existing API contracts).
    // --------------------------------------------------------

    const {
      identifier,
      email,
      phone,
      password,
    } = req.body;

    const rawIdentifier = identifier || email || phone;

    // --------------------------------------------------------
    // Validate input
    // --------------------------------------------------------

    if (!rawIdentifier || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Email/phone and password are required",
      });
    }

    // --------------------------------------------------------
    // Decide email vs phone, normalize accordingly
    // --------------------------------------------------------

    const usingEmail = looksLikeEmail(rawIdentifier);
    const normalizedEmail = usingEmail ? normalizeEmail(rawIdentifier) : null;
    const normalizedPhone = usingEmail ? null : normalizePhone(rawIdentifier);

    // --------------------------------------------------------
    // Find user
    // --------------------------------------------------------
    //
    // password has select:false in User model.
    // Therefore select it explicitly.
    //

    const user = usingEmail
      ? await User.findOne({ email: normalizedEmail }).select("+password")
      : await User.findOne({ phone: normalizedPhone }).select("+password");

    // --------------------------------------------------------
    // Invalid credentials
    // --------------------------------------------------------

    if (!user) {
      auditLoginAttempt(req, {
        user: null,
        success: false,
        reason: usingEmail ? "no_account_for_email" : "no_account_for_phone",
        normalizedEmail: normalizedEmail || normalizedPhone,
      });

      return res.status(401).json({
        success: false,
        message: usingEmail ? "Invalid email or password" : "Invalid phone number or password",
      });
    }

    // --------------------------------------------------------
    // Account status
    // --------------------------------------------------------

    if (!user.isActive) {
      auditLoginAttempt(req, { user, success: false, reason: "account_deactivated", normalizedEmail: normalizedEmail || normalizedPhone });

      return res.status(403).json({
        success: false,
        message:
          "Your account has been deactivated. Please contact support.",
      });
    }

    // --------------------------------------------------------
    // Account lockout (checked before the password, so a locked account reveals nothing)
    // --------------------------------------------------------

    if (isLockedOut(user)) {
      auditLoginAttempt(req, { user, success: false, reason: "account_locked", normalizedEmail: normalizedEmail || normalizedPhone });

      return res.status(423).json({
        success: false,
        message: `Too many failed sign-in attempts. Try again in ${lockoutMinutesRemaining(user)} minute(s).`,
      });
    }

    // --------------------------------------------------------
    // Compare password
    // --------------------------------------------------------

    // Phone-only accounts have no password. They sign in with a one-time code.
    if (!user.password) {
      auditLoginAttempt(req, { user, success: false, reason: "no_password_set", normalizedEmail: normalizedEmail || normalizedPhone });
      return res.status(401).json({
        success: false,
        message: "This account signs in with a one-time code sent to your mobile number.",
      });
    }

    const passwordMatch =
      await user.comparePassword(password);

    if (!passwordMatch) {
      await recordFailedLogin(user._id);
      auditLoginAttempt(req, { user, success: false, reason: "invalid_password", normalizedEmail: normalizedEmail || normalizedPhone });

      return res.status(401).json({
        success: false,
        message: usingEmail ? "Invalid email or password" : "Invalid phone number or password",
      });
    }

    // --------------------------------------------------------
    // Update last login; a successful sign-in clears the failure counter and any lock
    // --------------------------------------------------------

    user.lastLogin = new Date();
    user.failedLoginCount = 0;
    user.lockedUntil = null;

    /**
     * save() will NOT hash password again because
     * password has not been modified.
     */
    await user.save();

    auditLoginAttempt(req, { user, success: true, normalizedEmail: normalizedEmail || normalizedPhone });

    // --------------------------------------------------------
    // PHASE 10B — email verification status
    // --------------------------------------------------------
    //
    // Deliberately NOT blocking login here. Spec section 18: "Do NOT
    // break existing application behavior without checking current
    // frontend expectations" — the existing frontend (AuthContext /
    // Login.jsx) logs the user straight into their dashboard on any
    // 200 from this endpoint, with no unverified-user UI path today.
    // Making verification mandatory at this layer would silently lock
    // out every account created before Phase 10B (isVerified defaults
    // to false) with no way back in through the UI. Instead, the
    // verification state rides along on every response via
    // getSafeUser() (isVerified is a plain, non-select:false field) so
    // the frontend can show a "please verify your email" banner and
    // call resend-verification, without breaking anyone's ability to
    // log in today.
    // --------------------------------------------------------

    let message = "Login successful";

    if (user.role === "worker") {
      const verificationStatus =
        user.workerProfile?.verificationStatus;

      if (
        verificationStatus === "pending"
      ) {
        message =
          "Login successful. Your worker profile is pending admin verification.";
      }

      if (
        verificationStatus === "under_review"
      ) {
        message =
          "Login successful. Your worker profile is under admin review.";
      }

      if (
        verificationStatus === "rejected"
      ) {
        message =
          "Login successful. Your worker profile has been rejected.";
      }

      if (
        verificationStatus === "suspended"
      ) {
        message =
          "Login successful. Your worker profile is suspended.";
      }

      if (
        verificationStatus === "approved"
      ) {
        message =
          "Login successful. Your worker profile is approved.";
      }
    }

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return await sendAuthResponse(
      res,
      200,
      user,
      message,
      // PHASE 10B — lets the frontend show a "verify your email"
      // nudge without changing the shape of `user` or blocking login.
      { emailVerified: user.isVerified }
    );
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// SHARED GOOGLE ACCOUNT RESOLUTION
// ============================================================
// Used by POST /auth/google and by the Gmail OTP login, so both apply the
// same staff, deactivation and account-linking rules. Returns { user, created }
// or { error: { status, message } }.
// ============================================================

async function resolveGoogleAccount({ req, email, googleId, displayName }) {
    let user = (await User.findOne({ googleId })) || (await User.findOne({ email }));
    let created = false;

    if (user) {
      if (user.role === "admin" || user.role === "super_admin") {
        auditLoginAttempt(req, { user, success: false, reason: "google_not_allowed_for_staff", normalizedEmail: email });
        return { error: { status: 403, code: "STAFF_ACCOUNT", message: "Staff accounts must log in with email and password." } };
      }

      if (!user.isActive) {
        auditLoginAttempt(req, { user, success: false, reason: "account_deactivated", normalizedEmail: email });
        return { error: { status: 403, message: "Your account has been deactivated. Please contact support." } };
      }

      if (user.googleId && user.googleId !== googleId) {
        return { error: { status: 409, message: "This email is linked to a different Google account." } };
      }

      if (!user.googleId) {
        user.googleId = googleId;

        // Pre-hijack guard: if this email was registered with a password
        // but never verified, whoever set that password may not own the
        // email. Google just proved ownership, so kill the old password
        // and every old session before linking.
        if (!user.isVerified) {
          user.password = crypto.randomBytes(32).toString("hex"); // hashed by the pre-save hook
          await revokeAllSessions(user._id);
          user.tokensValidAfter = new Date(); // access tokens minted before the re-link are revoked
        }
      }

      user.isVerified = true; // Google already verified this email
      user.lastLogin = new Date();
      await user.save();
    } else {
      const name = (displayName || email.split("@")[0] || "").trim();

      user = await User.create({
        name: name.length >= 2 ? name.slice(0, 100) : `${name} user`.trim(),
        email,
        phone: "",
        password: crypto.randomBytes(32).toString("hex"),
        role: "user", // never taken from the request
        createdBy: null,
        isActive: true,
        isVerified: true,
        googleId,
        authProvider: "google",
        lastLogin: new Date(),
      });
      created = true;
    }

  return { user, created };
}

// ============================================================
// GOOGLE SIGN-IN / SIGN-UP
// ============================================================
//
// POST /api/v1/auth/google   body: { credential }
//
// `credential` is the Google ID token from Google Identity
// Services. It is verified server-side (signature, expiry,
// audience) — the frontend is never trusted for identity.
//
// - Existing account (by googleId, else by email) -> logs in and
//   links the Google id. Works for customers and workers.
// - No account -> creates a CUSTOMER (role "user"). Workers need
//   trade/city/documents, so they still register through
//   /register-worker; once that account exists they can use Google
//   to log in (same email).
// - admin / super_admin never use Google; staff stay on password.
// ============================================================

export const googleAuth = async (req, res, next) => {
  try {
    const { credential } = req.body || {};

    if (!credential || typeof credential !== "string") {
      return res.status(400).json({ success: false, message: "Google credential is required" });
    }

    let payload;
    try {
      payload = await verifyGoogleCredential(credential);
    } catch (err) {
      if (err.code === "GOOGLE_NOT_CONFIGURED") {
        logger.error("[auth] Google sign-in attempted but GOOGLE_CLIENT_ID is not set");
        return res.status(503).json({
          success: false,
          message: "Google sign-in is not available right now. Please use email and password.",
        });
      }
      logger.warn("[auth] Google ID token rejected", { reason: err?.message });
      return res.status(401).json({ success: false, message: googleRejectionMessage(err) });
    }

    if (!payload?.sub || !payload.email || !payload.email_verified) {
      return res.status(401).json({
        success: false,
        message: "Your Google account email is not verified.",
      });
    }

    const email = normalizeEmail(payload.email);
    const result = await resolveGoogleAccount({
      req,
      email,
      googleId: payload.sub,
      displayName: payload.name,
    });
    if (result.error) {
      return res.status(result.error.status).json({ success: false, message: result.error.message, code: result.error.code });
    }
    const { user, created } = result;

    auditLoginAttempt(req, { user, success: true, normalizedEmail: email });

    return await sendAuthResponse(
      res,
      created ? 201 : 200,
      user,
      created ? "Account created with Google" : "Login successful",
      { emailVerified: true, isNewAccount: created }
    );
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// GET CURRENT USER
// ============================================================
//
// GET /api/v1/auth/me
//
// Requires:
//
// protect middleware
//
// ============================================================

export const getMe = async (
  req,
  res,
  next
) => {
  try {
    /**
     * protect middleware should attach req.user.
     */

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication required",
      });
    }

    const user = await User.findById(
      req.user._id
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      user: getSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// UPDATE PROFILE (SELF) — PHASE 14F
// ============================================================
//
// PATCH /api/v1/auth/profile
//
// One self-service endpoint for the basic identity fields every
// role shares (name, phone) — customer/admin/super_admin never had
// any profile-edit endpoint before this phase. Workers can also use
// this for name/phone, but keep using the existing, richer
// PATCH /workers/me for worker-specific fields (categories, skills,
// city, bio, experience, address) — this endpoint deliberately does
// NOT duplicate that logic.
//
// Never editable here (spec section 21/8/9): role, permissions,
// verification status, rating, completedJobs, earnings, or any
// other admin/server-controlled field. Only name + phone are ever
// read from req.body.
// ============================================================

const PROFILE_SELF_EDITABLE_FIELDS = ["name", "phone", "email"];

export const updateProfile = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const { name, phone, email } = req.body;
    const updates = {};

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (trimmedName.length < 2) {
        return res.status(400).json({ success: false, message: "Name must contain at least 2 characters" });
      }
      updates.name = trimmedName;
    }

    if (phone !== undefined) {
      const normalizedPhone = normalizePhone(phone);
      if (user.authProvider === "phone" && normalizedPhone !== user.phone) {
        return res.status(400).json({ success: false, message: "Changing your sign-in number requires verification." });
      }
      if (!isValidPhone(normalizedPhone)) {
        return res.status(400).json({ success: false, message: "Please provide a valid phone number" });
      }

      if (normalizedPhone) {
        const existingPhoneUser = await findExistingPhone(normalizedPhone, user._id);
        if (existingPhoneUser) {
          return res.status(409).json({ success: false, message: "An account with this phone number already exists" });
        }
      }

      updates.phone = normalizedPhone;
    }

    if (email !== undefined) {
      const normalizedEmail = normalizeEmail(String(email));
      if (!isStrictEmailAddress(normalizedEmail)) {
        return res.status(400).json({ success: false, message: "Please provide a valid email address" });
      }
      if (normalizedEmail !== user.email) {
        if (user.authProvider === "google") {
          return res.status(400).json({ success: false, message: "Your email comes from your Google account and can't be changed." });
        }
        const emailTaken = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } }).select("_id").lean();
        if (emailTaken) {
          return res.status(409).json({ success: false, message: "An account with this email already exists" });
        }
        updates.email = normalizedEmail;
      }
    }

    // Only ever touches the allow-listed fields above — never role,
    // permissions, verification status, or any other protected field,
    // no matter what else is present in req.body.
    for (const field of PROFILE_SELF_EDITABLE_FIELDS) {
      if (updates[field] !== undefined) {
        user[field] = updates[field];
      }
    }
    // A new email address has not been verified yet.
    if (updates.email !== undefined) {
      user.isVerified = false;
      user.otpHash = null;
      user.otpExpires = null;
      user.passwordResetTokenHash = null;
      user.passwordResetExpires = null;
    }

    await user.save();

    logAuditAction(req, {
      action: AUDIT_ACTIONS.USER_UPDATED,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: "User updated their own profile",
      actor: user,
    });

    return res.status(200).json({
      success: true,
      message: "Profile updated",
      user: getSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// PROFILE PHOTO UPLOAD — PHASE 14F
// ============================================================
//
// POST /api/v1/auth/profile/photo
//
// Reuses the existing (already-configured, previously-unwired)
// Cloudinary client from config/cloudinary.js — no new upload
// provider introduced. Multer (already a dependency — see
// server.js's PHASE 10A comment noting it was added for exactly
// this future use) buffers the file in memory via
// middleware/upload.js; nothing is ever written to local disk or
// stored as binary in MongoDB — only the resulting Cloudinary URL
// is persisted on `profileImage`.
//
// If Cloudinary credentials are not configured in this environment,
// this returns 503 rather than pretending the upload succeeded —
// per the "never fake PASS" rule, callers (and the frontend) can
// detect and surface that clearly instead of silently failing.
// ============================================================

const isCloudinaryConfigured = () =>
  Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

export const uploadProfilePhoto = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        success: false,
        message: "Image upload is not available — Cloudinary is not configured in this environment.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "kaamsetu/profile-photos",
          public_id: String(user._id),
          overwrite: true,
          resource_type: "image",
          transformation: [{ width: 512, height: 512, crop: "fill", gravity: "face" }],
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });

    user.profileImage = uploadResult.secure_url;
    await user.save();

    logAuditAction(req, {
      action: AUDIT_ACTIONS.USER_UPDATED,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: "User updated their profile photo",
      actor: user,
    });

    return res.status(200).json({
      success: true,
      message: "Profile photo updated",
      user: getSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// PROFILE PHOTO REMOVAL — PHASE 14F
// ============================================================
//
// DELETE /api/v1/auth/profile/photo
// ============================================================

export const removeProfilePhoto = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (isCloudinaryConfigured() && user.profileImage) {
      // Best-effort cleanup — a failed destroy must never block the
      // user from clearing their own profile photo.
      try {
        await cloudinary.uploader.destroy(`kaamsetu/profile-photos/${user._id}`);
      } catch (destroyError) {
        logger.error("Cloudinary photo destroy failed", { error: destroyError.message, userId: user._id });
      }
    }

    user.profileImage = "";
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile photo removed",
      user: getSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// CREATE STAFF
// ============================================================
//
// POST /api/v1/auth/staff
//
// Protected endpoint.
//
// SUPER_ADMIN:
//     can create ADMIN
//
// ADMIN:
//     can NOT create ADMIN
//
// SUPER_ADMIN:
//     can create WORKER / USER if required
//
// ADMIN:
//     can create WORKER if your business flow requires it.
//
// SUPER_ADMIN:
//     can never be created from this endpoint.
//
// ============================================================

export const createStaff = async (
  req,
  res,
  next
) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      role,
      managedCities,
      permissions,
      categories,
      skills,
      experience,
      city,
      address,
    } = req.body;

    // --------------------------------------------------------
    // Validate required fields
    // --------------------------------------------------------

    if (
      !name ||
      !email ||
      !password ||
      !role
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email, password and role are required",
      });
    }

    // --------------------------------------------------------
    // Validate role
    // --------------------------------------------------------

    const allowedStaffRoles = [
      "admin",
      "worker",
      "user",
    ];

    if (!allowedStaffRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid staff role",
      });
    }

    // --------------------------------------------------------
    // SUPER_ADMIN cannot be created through API
    // --------------------------------------------------------

    if (role === "super_admin") {
      return res.status(403).json({
        success: false,
        message:
          "super_admin accounts cannot be created through this API",
      });
    }

    // --------------------------------------------------------
    // Check current requester
    // --------------------------------------------------------

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication required",
      });
    }

    // --------------------------------------------------------
    // ADMIN creation
    // --------------------------------------------------------
    //
    // ONLY SUPER_ADMIN can create ADMIN.
    //

    if (
      role === "admin" &&
      req.user.role !== "super_admin"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Only a super_admin can create admin accounts",
      });
    }

    // --------------------------------------------------------
    // WORKER creation
    // --------------------------------------------------------
    //
    // Admin or Super Admin can create workers.
    //

    if (
      role === "worker" &&
      ![
        "admin",
        "super_admin",
      ].includes(req.user.role)
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Only admin or super_admin can create worker accounts",
      });
    }

    // An admin (not super_admin) needs explicit "manage_workers" permission,
    // and the worker's city must fall inside the admin's managedCities.
    if (role === "worker" && req.user.role === "admin") {
      if (!req.user.hasPermission("manage_workers")) {
        return res.status(403).json({
          success: false,
          message:
            "Missing required permission: 'manage_workers'",
        });
      }

      const managedCities =
        req.user.adminProfile?.managedCities || [];

      if (!city || !managedCities.includes(city.trim())) {
        return res.status(403).json({
          success: false,
          message:
            "You can only create workers within your managed cities",
        });
      }
    }

    // --------------------------------------------------------
    // USER creation
    // --------------------------------------------------------
    //
    // Admin/Super Admin can create user accounts.
    //

    if (
      role === "user" &&
      ![
        "admin",
        "super_admin",
      ].includes(req.user.role)
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Only admin or super_admin can create user accounts through staff API",
      });
    }

    // An admin (not super_admin) needs explicit "manage_users" permission.
    if (
      role === "user" &&
      req.user.role === "admin" &&
      !req.user.hasPermission("manage_users")
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Missing required permission: 'manage_users'",
      });
    }

    // --------------------------------------------------------
    // Normalize email
    // --------------------------------------------------------

    const normalizedEmail =
      normalizeEmail(email);

    if (!isStrictEmailAddress(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    // --------------------------------------------------------
    // Duplicate email
    // --------------------------------------------------------

    const existingUser =
      await findExistingUser(normalizedEmail);

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists",
      });
    }

    // --------------------------------------------------------
    // Base account data
    // --------------------------------------------------------

    const userData = {
      name: name.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || "",
      password,
      role,

      createdBy: req.user._id,

      isActive: true,

      /**
       * Accounts created internally by admin/super_admin
       * can be considered verified.
       */
      isVerified: true,
    };

    // --------------------------------------------------------
    // ADMIN profile
    // --------------------------------------------------------

    if (role === "admin") {
      userData.adminProfile = {
        managedCities:
          Array.isArray(managedCities)
            ? managedCities
            : [],

        permissions:
          Array.isArray(permissions)
            ? permissions
            : [],
      };
    }

    // --------------------------------------------------------
    // WORKER profile
    // --------------------------------------------------------

    if (role === "worker") {
      if (
        !city ||
        !Array.isArray(categories) ||
        categories.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "City and at least one service category are required for worker creation",
        });
      }

      const categoryResult = await resolveCategories(categories);
      if (!categoryResult.ok) {
        return res.status(400).json({ success: false, message: categoryResult.message });
      }

      userData.workerProfile = {
        categories: categoryResult.categories,

        skills: Array.isArray(skills)
          ? skills
          : [],

        experience:
          Number(experience) || 0,

        city: city.trim(),

        address:
          address?.trim() || "",

        verificationStatus:
          "pending",

        verifiedBy: null,

        verifiedAt: null,

        rejectionReason: "",

        isAvailable: false,

        rating: 0,

        completedJobs: 0,

        profileImage: "",
      };
    }

    // --------------------------------------------------------
    // Create account
    // --------------------------------------------------------

    const user = await User.create(
      userData
    );

    // --------------------------------------------------------
    // PHASE 10C-1 — audit the staff account creation. Metadata is
    // deliberately limited to safe, non-sensitive fields — never the
    // password (see userData above, which is never logged as-is).
    // --------------------------------------------------------

    const STAFF_CREATION_ACTIONS = {
      admin: AUDIT_ACTIONS.ADMIN_CREATED,
      worker: AUDIT_ACTIONS.WORKER_CREATED,
      user: AUDIT_ACTIONS.USER_CREATED,
    };

    logAuditAction(req, {
      action: STAFF_CREATION_ACTIONS[role],
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: `${role} account created by ${req.user.role}`,
      metadata:
        role === "admin"
          ? { role, managedCities: userData.adminProfile.managedCities, permissions: userData.adminProfile.permissions }
          : role === "worker"
          ? { role, city: userData.workerProfile.city, categories: userData.workerProfile.categories }
          : { role },
    });

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return res.status(201).json({
      success: true,
      message:
        `${role} account created successfully`,
      user: getSafeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// VERIFY EMAIL — PHASE 10B
// ============================================================
//
// POST /api/v1/auth/verify-email
//
// Request:
//   { "email": "...", "otp": "123456" }
//
// Checks (in order): user exists, OTP not locked out, hash present,
// not expired, hash matches, purpose is "email_verification". On
// success: isVerified = true, and every OTP field is cleared so the
// code is single-use.
// ============================================================

export const verifyEmail = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Email and OTP are required",
      });
    }

    const normalizedEmail = normalizeEmail(email);

    // select:false fields must be explicitly requested.
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+otpHash +otpExpires +otpPurpose +otpAttempts"
    );

    // Generic error for every failure mode below (spec section 24 —
    // do not reveal whether the account exists or why verification
    // failed at a granular level).
    const invalidResponse = () =>
      res.status(400).json({
        success: false,
        message: "Invalid or expired verification code.",
      });

    if (!user) {
      return invalidResponse();
    }

    if (user.isVerified) {
      return res.status(200).json({
        success: true,
        message: "Email already verified",
      });
    }

    if (!user.otpHash || user.otpPurpose !== "email_verification") {
      return invalidResponse();
    }

    // --------------------------------------------------------
    // Brute-force protection (spec section 9)
    // --------------------------------------------------------

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      user.otpHash = null;
      user.otpExpires = null;
      user.otpPurpose = null;
      user.otpAttempts = 0;
      await user.save({ validateBeforeSave: false });
      return invalidResponse();
    }

    if (!user.otpExpires || user.otpExpires.getTime() < Date.now()) {
      return invalidResponse();
    }

    // Reserve this attempt ATOMICALLY before comparing. The filter pins the
    // OTP identity (otpHash) and requires attempts < MAX, so a burst of
    // parallel requests cannot all read the same count and each get a guess
    // in: only as many requests as remain under the cap ever reach the
    // comparison below. (A read-compare-then-save here let concurrent guesses
    // bypass the cap — see __integration_tests__/otpAttemptCap.integration.test.js.)
    const reserved = await User.updateOne(
      { _id: user._id, otpHash: user.otpHash, otpAttempts: { $lt: OTP_MAX_ATTEMPTS } },
      { $inc: { otpAttempts: 1 } }
    );
    if (reserved.modifiedCount !== 1) {
      return invalidResponse();
    }

    const isMatch = safeCompareHash(String(otp).trim(), user.otpHash);

    if (!isMatch) {
      return invalidResponse();
    }

    // --------------------------------------------------------
    // Success — mark verified, consume the OTP (single-use). Conditional on
    // the same OTP hash, so a concurrent correct submission can't verify twice.
    // --------------------------------------------------------

    const consumed = await User.updateOne(
      { _id: user._id, otpHash: user.otpHash },
      {
        $set: {
          isVerified: true,
          otpHash: null,
          otpExpires: null,
          otpPurpose: null,
          otpAttempts: 0,
        },
      }
    );
    if (consumed.modifiedCount !== 1) {
      const latest = await User.findById(user._id).select("isVerified");
      if (latest?.isVerified) {
        return res.status(200).json({ success: true, message: "Email already verified" });
      }
      return invalidResponse();
    }

    // PHASE 10C-1 — req.user does not exist on this public endpoint;
    // the just-verified `user` is passed as an explicit actor.
    logAuditAction(req, {
      action: AUDIT_ACTIONS.EMAIL_VERIFIED,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: "Email verified via OTP",
      metadata: { verificationMethod: "otp" },
      actor: user,
    });

    return res.status(200).json({
      success: true,
      message: "Email verified successfully",
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// RESEND VERIFICATION — PHASE 10B
// ============================================================
//
// POST /api/v1/auth/resend-verification
//
// Request:
//   { "email": "..." }
//
// Always returns the same generic response, whether or not the
// account exists or is already verified (spec section 7/24). Rate
// limited at the route level (otpRequestLimiter — spec section 10).
// ============================================================

export const resendVerification = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await findExistingUser(normalizedEmail);

    // Do not reveal whether the account exists or is already
    // verified — same response either way.
    if (user && !user.isVerified) {
      // Previous OTP is implicitly invalidated: issueEmailVerificationOtp
      // overwrites otpHash/otpExpires/otpAttempts with a fresh set.
      await issueEmailVerificationOtp(user);
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_VERIFICATION_SENT_MESSAGE,
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// FORGOT PASSWORD — PHASE 10B
// ============================================================
//
// POST /api/v1/auth/forgot-password
//
// Request:
//   { "email": "..." }
//
// Always returns the same generic response (spec section 24). Rate
// limited at the route level (otpRequestLimiter).
// ============================================================

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await findExistingUser(normalizedEmail);

    if (user) {
      const rawToken = generateRawToken(32);

      user.passwordResetTokenHash = hashSecret(rawToken);
      user.passwordResetExpires = minutesFromNow(PASSWORD_RESET_EXPIRES_MINUTES);
      await user.save({ validateBeforeSave: false });

      const resetUrl = `${FRONTEND_URL}/reset-password?token=${rawToken}`;

      // PHASE 13B-1: queued instead of sent inline — see
      // issueEmailVerificationOtp()'s comment above for the same
      // rationale. queueEmail() never throws, so a broken mail
      // provider still can never turn into a leaked "this account
      // exists" signal or a blocked response.
      await queueEmail(EMAIL_JOB_TYPES.PASSWORD_RESET, {
        userId: user._id,
        resetUrl,
        expiresMinutes: PASSWORD_RESET_EXPIRES_MINUTES,
        secretHash: user.passwordResetTokenHash,
      });

      // PHASE 10C-1 — only logged when an account actually exists;
      // the generic response above already avoids revealing that
      // either way (spec section 24), and there is no real actor/
      // event to record for an email that matches no account.
      logAuditAction(req, {
        action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        description: "Password reset requested",
        actor: user,
      });
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_RESET_SENT_MESSAGE,
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// RESET PASSWORD — PHASE 10B
// ============================================================
//
// POST /api/v1/auth/reset-password
//
// Request:
//   { "token": "...", "password": "...", "confirmPassword": "..." }
//
// Hash once using the same helper as the save hook. Consume the
// reset token and change the password in one conditional write.
// ============================================================

export const resetPassword = async (req, res, next) => {
  try {
    const { token, password, confirmPassword } = req.body;

    if (![token, password, confirmPassword].every((v) => typeof v === "string" && v.length)) {
      return res.status(400).json({ success: false, message: "Token, password and confirmPassword are required" });
    }
    if (password.length < 8 || password !== confirmPassword) {
      return res.status(400).json({ success: false, message: password.length < 8
        ? "Password must contain at least 8 characters" : "Password and confirmPassword do not match" });
    }

    const invalidResponse = () => res.status(400).json({ success: false, message: "Invalid or expired password reset token." });
    const tokenHash = hashSecret(token);
    const match = { passwordResetTokenHash: tokenHash, passwordResetExpires: { $gt: new Date() } };
    if (!(await User.exists(match))) return invalidResponse();

    const hashed = await hashPassword(password);
    const user = await User.findOneAndUpdate(
      { ...match, passwordResetExpires: { $gt: new Date() } },
      { $set: { password: hashed, passwordResetTokenHash: null, passwordResetExpires: null,
        tokensValidAfter: new Date(), failedLoginCount: 0, lockedUntil: null } },
      { returnDocument: "after" }
    );
    if (!user) return invalidResponse();
    await revokeAllSessions(user._id);

    logAuditAction(req, {
      action: AUDIT_ACTIONS.PASSWORD_RESET,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: "Password reset via reset token",
      actor: user,
    });

    return res.status(200).json({
      success: true,
      message: "Password has been reset successfully",
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// CHANGE PASSWORD — PHASE 10B
// ============================================================
//
// POST /api/v1/auth/change-password
//
// Protected (requires `protect` middleware — req.user is the
// authenticated user, so this can never change another user's
// password).
//
// Request:
//   { "currentPassword": "...", "newPassword": "...", "confirmPassword": "..." }
// ============================================================

export const changePassword = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "currentPassword, newPassword and confirmPassword are required",
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must contain at least 8 characters",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "newPassword and confirmPassword do not match",
      });
    }

    // req.user came from the `protect` middleware, which loads the
    // user WITHOUT +password (select:false). Re-fetch with it here —
    // never trust/reuse a password hash that might already be stale.
    const user = await User.findById(req.user._id).select("+password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const currentMatches = await user.comparePassword(currentPassword);

    if (!currentMatches) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect",
      });
    }

    const newIsSameAsCurrent = await user.comparePassword(newPassword);

    if (newIsSameAsCurrent) {
      return res.status(400).json({
        success: false,
        message: "New password must be different from the current password",
      });
    }

    user.password = newPassword;
    user.tokensValidAfter = new Date(); // revoke every existing access token (this device re-authenticates via the refresh cookie)
    await user.save();

    // Sign out every other device, then keep this one signed in.
    await revokeAllSessions(user._id);
    res.cookie(REFRESH_COOKIE_NAME, await startSession(user, req), refreshCookieOptions());

    logAuditAction(req, {
      action: AUDIT_ACTIONS.PASSWORD_CHANGED,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      description: "Password changed by user",
    });

    return res.status(200).json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// REFRESH / LOGOUT
// ============================================================
//
// POST /api/v1/auth/refresh   — cookie only; requires the
//   X-Requested-With header so a cross-site form post cannot trigger it
//   (a custom header forces a CORS preflight, which only allow-listed
//   origins pass).
// POST /api/v1/auth/logout    — revokes this device's session.
// POST /api/v1/auth/logout-all — protected; revokes every session.

const clearRefreshCookie = (res) => {
  const { maxAge, ...options } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, { ...options, path: REFRESH_COOKIE_PATH });
};

export const refresh = async (req, res, next) => {
  try {
    if (!req.headers["x-requested-with"]) {
      return res.status(400).json({ success: false, message: "Missing X-Requested-With header" });
    }
    const raw = req.cookies?.[REFRESH_COOKIE_NAME];
    const { user, refreshToken } = await rotateSession(raw, req);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());
    return res.status(200).json({
      success: true,
      token: generateToken(user),
      user: getSafeUser(user),
    });
  } catch (error) {
    if (error instanceof SessionError) {
      // A definitive rejection clears the dead cookie; a race keeps it.
      if (error.code !== "REFRESH_IN_PROGRESS") clearRefreshCookie(res);
      return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
    }
    return next(error);
  }
};

export const logout = async (req, res, next) => {
  try {
    await revokeSession(req.cookies?.[REFRESH_COOKIE_NAME]);
    clearRefreshCookie(res);
    return res.status(200).json({ success: true, message: "Logged out" });
  } catch (error) {
    return next(error);
  }
};

export const logoutAll = async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $set: { tokensValidAfter: new Date() } });
    await revokeAllSessions(req.user._id);
    clearRefreshCookie(res);
    logAuditAction(req, {
      action: AUDIT_ACTIONS.LOGOUT,
      resourceType: AUDIT_RESOURCE_TYPES.AUTH,
      resourceId: req.user._id,
      description: "User signed out of all devices",
    });
    return res.status(200).json({ success: true, message: "Signed out of all devices" });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// OTP LOGIN — mobile customers
// ============================================================
//
// Two ways in, one verification step. No password is asked for.
//   • Mobile number: a 6-digit code is texted to the number.
//   • Google: after Google confirms the Gmail address, a 6-digit code is
//     emailed to that same address. Only after it is entered is the
//     account signed in.
//
// A phone-only account is created on first verify. It has just the number;
// name and email are added when the customer books.
//
// Endpoints:
//   POST /auth/otp/phone    { phone }        -> { challengeId, maskedTarget }
//   POST /auth/otp/google   { credential }   -> { challengeId, maskedTarget }
//   POST /auth/otp/resend   { challengeId }  -> { challengeId, maskedTarget }
//   POST /auth/otp/verify   { challengeId, code } -> { token, user }
// ============================================================

const OTP_LOGIN_EXPIRES_MINUTES = Number(process.env.OTP_LOGIN_EXPIRES_MINUTES) || 5;
const OTP_RESEND_COOLDOWN_SECONDS = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 30;
const INDIAN_MOBILE_E164 = /^\+91[6-9]\d{9}$/;

/** Code delivery failed (SMS not configured, provider error, SMTP error). Nothing is stored. */
class OtpDeliveryError extends Error {
  constructor(cause) {
    super("Could not send the login code");
    this.name = "OtpDeliveryError";
    this.cause = cause;
  }
}

const otpDeliveryFailed = (res) =>
  res.status(503).json({
    success: false,
    message: "We can't send login codes right now. Please try again in a few minutes.",
  });

/** "+919789747833" -> "+91 •••••• 7833" */
const maskPhone = (phone) => {
  const digits = phone.replace(/\D/g, "");
  return `+${digits.slice(0, 2)} •••••• ${digits.slice(-4)}`;
};

/** "lavienrose405@gmail.com" -> "l•••••@gmail.com" */
const maskEmail = (email) => {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}${"•".repeat(Math.max(3, local.length - 1))}@${domain}`;
};

const maskTarget = (challenge) => (challenge.kind === "phone" ? maskPhone(challenge.target) : maskEmail(challenge.target));

const secondsSince = (date) => (Date.now() - new Date(date).getTime()) / 1000;

const challengeResponse = (challenge) => ({
  success: true,
  challengeId: challenge._id,
  maskedTarget: maskTarget(challenge),
  expiresInSeconds: OTP_LOGIN_EXPIRES_MINUTES * 60,
  resendInSeconds: OTP_RESEND_COOLDOWN_SECONDS,
});

/**
 * A first request is saved only after delivery. Reserve a resend in one
 * database write so parallel taps cannot send two different codes. Restore
 * the previous challenge if delivery fails and the reservation still belongs to us.
 */
async function issueOtpCode(challenge) {
  const code = generateOtp(6);
  const previous = {
    codeHash: challenge.codeHash,
    attempts: challenge.attempts,
    lastSentAt: challenge.lastSentAt,
    expiresAt: challenge.expiresAt,
  };
  challenge.codeHash = hashSecret(`${challenge._id}:${code}`);
  challenge.attempts = 0;
  challenge.lastSentAt = new Date();
  challenge.expiresAt = minutesFromNow(OTP_LOGIN_EXPIRES_MINUTES);
  const resend = !challenge.isNew;
  if (resend) {
    const reserved = await OtpChallenge.findOneAndUpdate(
      { _id: challenge._id, lastSentAt: previous.lastSentAt, codeHash: previous.codeHash,
        attempts: previous.attempts, expiresAt: { $gt: new Date() } },
      { $set: { codeHash: challenge.codeHash, lastSentAt: challenge.lastSentAt,
        attempts: 0, expiresAt: challenge.expiresAt } }
    );
    if (!reserved) return false;
  }

  try {
    if (challenge.kind === "phone") {
      await sendLoginOtpSms({ phone: challenge.target, code, expiresMinutes: OTP_LOGIN_EXPIRES_MINUTES });
    } else {
      await sendVerificationOtpEmail({ to: challenge.target, name: "", otp: code, expiresMinutes: OTP_LOGIN_EXPIRES_MINUTES });
    }
  } catch (error) {
    if (resend) {
      await OtpChallenge.updateOne(
        { _id: challenge._id, codeHash: challenge.codeHash, lastSentAt: challenge.lastSentAt },
        { $set: previous }
      );
    }
    logger.error("Login OTP delivery failed", { kind: challenge.kind, code: error.code });
    throw new OtpDeliveryError(error);
  }

  if (!resend) await challenge.save();
  return true;
}

/** Returns seconds left before a new code may be sent to this target, or 0 if allowed now. */
async function resendWait(kind, target) {
  const last = await OtpChallenge.findOne({ kind, target }).sort({ lastSentAt: -1 }).select("lastSentAt").lean();
  if (!last) return 0;
  const elapsed = secondsSince(last.lastSentAt);
  return elapsed < OTP_RESEND_COOLDOWN_SECONDS ? Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsed) : 0;
}

const tooSoon = (res, seconds) =>
  res.status(429).json({
    success: false,
    message: `Please wait ${seconds} seconds before requesting another code.`,
    retryAfterSeconds: seconds,
  });

/** POST /auth/otp/phone  body: { phone } */
export const requestPhoneOtp = async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!INDIAN_MOBILE_E164.test(phone)) {
      return res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number" });
    }

    const wait = await resendWait("phone", phone);
    if (wait > 0) return tooSoon(res, wait);

    const challenge = new OtpChallenge({
      kind: "phone",
      target: phone,
      codeHash: "pending",
      expiresAt: minutesFromNow(OTP_LOGIN_EXPIRES_MINUTES),
    });
    await issueOtpCode(challenge);
    return res.status(200).json(challengeResponse(challenge));
  } catch (error) {
    if (error instanceof OtpDeliveryError) return otpDeliveryFailed(res);
    return next(error);
  }
};

/** POST /auth/otp/google  body: { credential } — Google confirms the Gmail, then a code is emailed to it. */
export const requestGoogleOtp = async (req, res, next) => {
  try {
    const { credential } = req.body || {};
    if (!credential || typeof credential !== "string") {
      return res.status(400).json({ success: false, message: "Google credential is required" });
    }

    let payload;
    try {
      payload = await verifyGoogleCredential(credential);
    } catch (err) {
      if (err.code === "GOOGLE_NOT_CONFIGURED") {
        logger.error("[auth] Google OTP sign-in attempted but GOOGLE_CLIENT_ID is not set");
        return res.status(503).json({ success: false, message: "Google sign-in is not available right now." });
      }
      logger.warn("[auth] Google ID token rejected", { reason: err?.message });
      return res.status(401).json({ success: false, message: googleRejectionMessage(err) });
    }
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      return res.status(401).json({ success: false, message: "Your Google account email is not verified." });
    }

    const email = normalizeEmail(payload.email);
    const staff = await User.findOne({ email, role: { $in: ["admin", "super_admin"] } }).select("_id").lean();
    if (staff) {
      return res.status(403).json({ success: false, code: "STAFF_ACCOUNT", message: "Staff accounts must log in with email and password." });
    }

    const wait = await resendWait("google", email);
    if (wait > 0) return tooSoon(res, wait);

    const challenge = new OtpChallenge({
      kind: "google",
      target: email,
      googleId: payload.sub,
      googleName: String(payload.name || "").slice(0, 100),
      codeHash: "pending",
      expiresAt: minutesFromNow(OTP_LOGIN_EXPIRES_MINUTES),
    });
    await issueOtpCode(challenge);
    return res.status(200).json(challengeResponse(challenge));
  } catch (error) {
    if (error instanceof OtpDeliveryError) return otpDeliveryFailed(res);
    return next(error);
  }
};

/** POST /auth/otp/resend  body: { challengeId } — sends a new code to the same number or email. */
export const resendLoginOtp = async (req, res, next) => {
  try {
    const { challengeId } = req.body || {};
    if (!mongoose.isValidObjectId(challengeId)) {
      return res.status(400).json({ success: false, message: "This code request has expired. Start again." });
    }

    const challenge = await OtpChallenge.findById(challengeId).select("+codeHash");
    if (!challenge || challenge.expiresAt <= new Date()) {
      return res.status(400).json({ success: false, message: "This code request has expired. Start again." });
    }

    const wait = secondsSince(challenge.lastSentAt) < OTP_RESEND_COOLDOWN_SECONDS
      ? Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - secondsSince(challenge.lastSentAt))
      : 0;
    if (wait > 0) return tooSoon(res, wait);

    if (!await issueOtpCode(challenge)) return tooSoon(res, OTP_RESEND_COOLDOWN_SECONDS);
    return res.status(200).json(challengeResponse(challenge));
  } catch (error) {
    if (error instanceof OtpDeliveryError) return otpDeliveryFailed(res);
    return next(error);
  }
};

/** Finds or creates the account for a verified phone number. */
async function resolvePhoneAccount({ req, phone }) {
  const user = await User.findOne({ phone });

  if (user) {
    if (user.role === "admin" || user.role === "super_admin") {
      auditLoginAttempt(req, { user, success: false, reason: "otp_not_allowed_for_staff", normalizedEmail: phone });
      return { error: { status: 403, code: "STAFF_ACCOUNT", message: "Staff accounts must log in with email and password." } };
    }
    if (!user.isActive) {
      auditLoginAttempt(req, { user, success: false, reason: "account_deactivated", normalizedEmail: phone });
      return { error: { status: 403, message: "Your account has been deactivated. Please contact support." } };
    }
    user.lastLogin = new Date();
    user.failedLoginCount = 0;
    user.lockedUntil = null;
    await user.save();
    return { user, created: false };
  }

  const created = await User.create({
    phone,
    role: "user", // OTP sign-up only ever creates customers
    authProvider: "phone",
    createdBy: null,
    isActive: true,
    isVerified: false,
    lastLogin: new Date(),
  });
  return { user: created, created: true };
}

/** POST /auth/otp/verify  body: { challengeId, code } */
export const verifyLoginOtp = async (req, res, next) => {
  try {
    const { challengeId, code } = req.body || {};
    const submitted = String(code ?? "").trim();
    if (!mongoose.isValidObjectId(challengeId) || !/^\d{6}$/.test(submitted)) {
      return res.status(400).json({ success: false, message: "Enter the 6-digit code we sent you." });
    }

    const challenge = await OtpChallenge.findById(challengeId).select("+codeHash");
    if (!challenge) {
      return res.status(400).json({ success: false, message: "This code is no longer valid. Request a new one." });
    }
    if (new Date(challenge.expiresAt) <= new Date()) {
      return res.status(400).json({ success: false, message: "This code has expired. Request a new one." });
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({ success: false, message: "Too many wrong attempts. Request a new code." });
    }

    // A concurrent resend must invalidate any request still checking an older code.
    const active = { _id: challenge._id, codeHash: challenge.codeHash,
      attempts: { $lt: OTP_MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } };
    if (!safeCompareHash(`${challenge._id}:${submitted}`, challenge.codeHash)) {
      const updated = await OtpChallenge.findOneAndUpdate(active, { $inc: { attempts: 1 } }, { returnDocument: "after" });
      const left = updated ? OTP_MAX_ATTEMPTS - updated.attempts : 0;
      if (left <= 0) {
        return res.status(429).json({ success: false, message: "Too many wrong attempts. Request a new code." });
      }
      return res.status(400).json({
        success: false,
        message: `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`,
        attemptsLeft: left,
      });
    }

    // Single use: only the request that deletes the document may sign in.
    const consumed = await OtpChallenge.findOneAndDelete(active);
    if (!consumed) {
      return res.status(400).json({ success: false, message: "This code is no longer valid. Request a new one." });
    }

    let account;
    if (consumed.kind === "phone") {
      account = await resolvePhoneAccount({ req, phone: consumed.target });
    } else {
      account = await resolveGoogleAccount({
        req,
        email: consumed.target,
        googleId: consumed.googleId,
        displayName: consumed.googleName,
      });
    }
    if (account.error) {
      return res.status(account.error.status).json({ success: false, message: account.error.message, code: account.error.code });
    }

    const { user, created } = account;
    auditLoginAttempt(req, { user, success: true, normalizedEmail: consumed.target });
    return await sendAuthResponse(
      res,
      created ? 201 : 200,
      user,
      created ? "Account created" : "Login successful",
      { emailVerified: user.isVerified, isNewAccount: created }
    );
  } catch (error) {
    return next(error);
  }
};
