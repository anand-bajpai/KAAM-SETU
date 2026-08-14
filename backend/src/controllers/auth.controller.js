import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { notifyAdminsForCity } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES } from "../constants/socketEvents.js";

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
  message
) => {
  const token = generateToken(user);

  return res.status(statusCode).json({
    success: true,
    message,
    token,
    user: getSafeUser(user),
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
    // Response
    // --------------------------------------------------------

    return sendAuthResponse(
      res,
      201,
      user,
      "User registration successful"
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
      console.error(`[Notification] failed to send ${SOCKET_EVENTS.WORKER_VERIFICATION_REQUIRED}:`, error.message);
    });

    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    return sendAuthResponse(
      res,
      201,
      user,
      "Worker registration successful. Your profile is pending admin verification."
    );
  } catch (error) {
    return next(error);
  }
};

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

    // --------------------------------------------------------
    // Worker-specific login information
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
      message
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