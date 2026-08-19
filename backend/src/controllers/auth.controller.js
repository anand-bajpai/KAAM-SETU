import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { notifyAdminsForCity } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES } from "../constants/socketEvents.js";
import { queueEmail } from "../services/queueService.js";
import { EMAIL_JOB_TYPES } from "../constants/emailJobs.js";
import { generateOtp, generateRawToken, hashSecret, safeCompareHash, minutesFromNow } from "../utils/tokens.js";
import { logAuditAction } from "../utils/auditLogger.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";
import logger from "../utils/logger.js";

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

const JWT_EXPIRES_IN =
  process.env.JWT_EXPIRES_IN || "7d";

// ============================================================
// PHASE 10B — EMAIL VERIFICATION / PASSWORD RESET CONFIG
// ============================================================

const OTP_EXPIRES_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES) || 10; // spec section 8: 5–10 min
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5; // spec section 9
const PASSWORD_RESET_EXPIRES_MINUTES = Number(process.env.PASSWORD_RESET_EXPIRES_MINUTES) || 30; // spec section 11: 15–30 min
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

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

const sendAuthResponse = (
  res,
  statusCode,
  user,
  message,
  extra = {}
) => {
  const token = generateToken(user);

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
    // Normalize email
    // --------------------------------------------------------

    const normalizedEmail = normalizeEmail(email);

    // --------------------------------------------------------
    // Check duplicate email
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
    // Create USER
    // --------------------------------------------------------

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || "",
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

    return sendAuthResponse(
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

    // --------------------------------------------------------
    // Normalize email
    // --------------------------------------------------------

    const normalizedEmail = normalizeEmail(email);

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
    // Create WORKER
    // --------------------------------------------------------

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || "",
      password,

      role: "worker",

      createdBy: null,

      isActive: true,

      isVerified: false,

      workerProfile: {
        categories: categories.map((item) =>
          String(item).trim().toLowerCase()
        ),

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

    return sendAuthResponse(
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
    const {
      email,
      password,
    } = req.body;

    // --------------------------------------------------------
    // Validate input
    // --------------------------------------------------------

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Email and password are required",
      });
    }

    // --------------------------------------------------------
    // Normalize email
    // --------------------------------------------------------

    const normalizedEmail =
      normalizeEmail(email);

    // --------------------------------------------------------
    // Find user
    // --------------------------------------------------------
    //
    // password has select:false in User model.
    // Therefore select it explicitly.
    //

    const user = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    // --------------------------------------------------------
    // Invalid credentials
    // --------------------------------------------------------

    if (!user) {
      auditLoginAttempt(req, { user: null, success: false, reason: "no_account_for_email", normalizedEmail });

      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password",
      });
    }

    // --------------------------------------------------------
    // Account status
    // --------------------------------------------------------

    if (!user.isActive) {
      auditLoginAttempt(req, { user, success: false, reason: "account_deactivated", normalizedEmail });

      return res.status(403).json({
        success: false,
        message:
          "Your account has been deactivated. Please contact support.",
      });
    }

    // --------------------------------------------------------
    // Compare password
    // --------------------------------------------------------

    const passwordMatch =
      await user.comparePassword(password);

    if (!passwordMatch) {
      auditLoginAttempt(req, { user, success: false, reason: "invalid_password", normalizedEmail });

      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password",
      });
    }

    // --------------------------------------------------------
    // Update last login
    // --------------------------------------------------------

    user.lastLogin = new Date();

    /**
     * save() will NOT hash password again because
     * password has not been modified.
     */
    await user.save();

    auditLoginAttempt(req, { user, success: true, normalizedEmail });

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

    return sendAuthResponse(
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

      userData.workerProfile = {
        categories,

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

    const isMatch = safeCompareHash(String(otp).trim(), user.otpHash);

    if (!isMatch) {
      user.otpAttempts += 1;
      await user.save({ validateBeforeSave: false });
      return invalidResponse();
    }

    // --------------------------------------------------------
    // Success — mark verified, clear OTP (single-use)
    // --------------------------------------------------------

    user.isVerified = true;
    user.otpHash = null;
    user.otpExpires = null;
    user.otpPurpose = null;
    user.otpAttempts = 0;
    await user.save({ validateBeforeSave: false });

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
// IMPORTANT: assigns `user.password = newPassword` and calls
// `user.save()` — the model's existing pre("save") bcrypt hook does
// the hashing. Never bcrypt manually here (would double-hash).
// ============================================================

export const resetPassword = async (req, res, next) => {
  try {
    const { token, password, confirmPassword } = req.body;

    if (!token || !password || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Token, password and confirmPassword are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must contain at least 8 characters",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Password and confirmPassword do not match",
      });
    }

    const tokenHash = hashSecret(token);

    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
    }).select("+passwordResetTokenHash +passwordResetExpires +password");

    const invalidResponse = () =>
      res.status(400).json({
        success: false,
        message: "Invalid or expired password reset token.",
      });

    if (!user || !user.passwordResetExpires) {
      return invalidResponse();
    }

    if (user.passwordResetExpires.getTime() < Date.now()) {
      return invalidResponse();
    }

    // --------------------------------------------------------
    // Set new password — model pre("save") hook hashes it.
    // --------------------------------------------------------

    user.password = password;

    // Token is single-use — clear it as part of the same save.
    user.passwordResetTokenHash = null;
    user.passwordResetExpires = null;

    await user.save();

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
    await user.save();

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
