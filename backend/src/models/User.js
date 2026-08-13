import mongoose from "mongoose";
import bcrypt from "bcryptjs";

/**
 * ============================================================
 * KAAMSETU - USER MODEL
 * ============================================================
 *
 * Single User collection for all platform roles:
 *
 * SUPER_ADMIN
 *     ↓
 * ADMIN
 *     ↓
 * WORKER
 *     ↓
 * USER
 *
 * Roles:
 * - super_admin → complete platform control
 * - admin       → platform operations / worker verification
 * - worker      → service provider
 * - user        → customer
 *
 * We use one User collection instead of separate collections.
 * Role-specific information is stored inside workerProfile
 * and adminProfile.
 */

// ============================================================
// ROLES
// ============================================================

export const ROLES = [
  "super_admin",
  "admin",
  "worker",
  "user",
];

// ============================================================
// ADMIN PERMISSIONS
// ============================================================

export const ADMIN_PERMISSIONS = [
  "manage_users",
  "manage_workers",
  "verify_workers",
  "manage_bookings",
  "manage_reviews",
  "manage_complaints",
  "manage_payments",
  "manage_services",
  "manage_categories",
];

// ============================================================
// WORKER VERIFICATION STATUS
// ============================================================

export const WORKER_VERIFICATION_STATUS = [
  "pending",
  "under_review",
  "approved",
  "rejected",
  "suspended",
];

// ============================================================
// WORKER PROFILE SCHEMA
// ============================================================

const workerProfileSchema = new mongoose.Schema(
  {
    /**
     * Services/categories the worker provides.
     *
     * Example:
     * ["electrician", "ac-repair"]
     */
    categories: [
      {
        type: String,
        trim: true,
      },
    ],

    /**
     * Specific skills.
     *
     * Example:
     * ["wiring", "fan-repair", "mcb-repair"]
     */
    skills: [
      {
        type: String,
        trim: true,
      },
    ],

    /**
     * Years of professional experience.
     */
    experience: {
      type: Number,
      min: 0,
      default: 0,
    },

    /**
     * Short worker introduction.
     */
    bio: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    /**
     * Worker city.
     */
    city: {
      type: String,
      trim: true,
    },

    /**
     * Worker address.
     */
    address: {
      type: String,
      trim: true,
      default: "",
    },

    /**
     * Worker verification workflow.
     *
     * pending
     *    ↓
     * under_review
     *    ↓
     * approved / rejected
     */
    verificationStatus: {
      type: String,
      enum: WORKER_VERIFICATION_STATUS,
      default: "pending",
    },

    /**
     * Admin who verified/rejected the worker.
     */
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    /**
     * Verification date.
     */
    verifiedAt: {
      type: Date,
      default: null,
    },

    /**
     * Optional rejection reason.
     */
    rejectionReason: {
      type: String,
      trim: true,
      default: "",
    },

    /**
     * Worker availability.
     *
     * true  → accepting jobs
     * false → currently unavailable
     */
    isAvailable: {
      type: Boolean,
      default: true,
    },

    /**
     * Average worker rating.
     */
    rating: {
      type: Number,
      min: 0,
      max: 5,
      default: 0,
    },

    /**
     * Total completed jobs.
     */
    completedJobs: {
      type: Number,
      min: 0,
      default: 0,
    },

    /**
     * Worker profile image.
     */
    profileImage: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    _id: false,
  }
);

// ============================================================
// ADMIN PROFILE SCHEMA
// ============================================================

const adminProfileSchema = new mongoose.Schema(
  {
    /**
     * Cities this admin is allowed to manage.
     *
     * Example:
     * ["Noida", "Ghaziabad"]
     *
     * Empty array can later mean all cities,
     * depending on your authorization logic.
     */
    managedCities: [
      {
        type: String,
        trim: true,
      },
    ],

    /**
     * Admin permissions.
     *
     * Example:
     * [
     *   "manage_workers",
     *   "verify_workers",
     *   "manage_bookings"
     * ]
     */
    permissions: [
      {
        type: String,
        enum: ADMIN_PERMISSIONS,
      },
    ],
  },
  {
    _id: false,
  }
);

// ============================================================
// USER SCHEMA
// ============================================================

const userSchema = new mongoose.Schema(
  {
    // ========================================================
    // BASIC INFORMATION
    // ========================================================

    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must contain at least 2 characters"],
      maxlength: [100, "Name cannot exceed 100 characters"],
    },

    // ========================================================
    // EMAIL
    // ========================================================

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,

      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address",
      ],
    },

    // ========================================================
    // PHONE
    // ========================================================

    phone: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },

    // ========================================================
    // PASSWORD
    // ========================================================

    /**
     * Password is never returned by default.
     *
     * Login:
     *
     * User.findOne({ email }).select("+password")
     */
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must contain at least 8 characters"],
      select: false,
    },

    // ========================================================
    // ROLE
    // ========================================================

    /**
     * IMPORTANT:
     *
     * Public registration should ONLY allow:
     *
     * user
     * worker
     *
     * admin and super_admin must be created through
     * protected administrative flows.
     */
    role: {
      type: String,
      enum: {
        values: ROLES,
        message: "Invalid user role",
      },
      default: "user",
      index: true,
    },

    // ========================================================
    // ACCOUNT CREATOR
    // ========================================================

    /**
     * Who created this account?
     *
     * USER:
     * Usually null because user self-registers.
     *
     * WORKER:
     * Can be created/managed by admin.
     *
     * ADMIN:
     * Created by super_admin.
     *
     * SUPER_ADMIN:
     * Created through secure initial setup/seed.
     */
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    // ========================================================
    // ACCOUNT STATUS
    // ========================================================

    /**
     * Account can be activated/deactivated.
     *
     * true  → login allowed
     * false → login blocked
     */
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    // ========================================================
    // EMAIL / ACCOUNT VERIFICATION
    // ========================================================

    /**
     * General account verification.
     *
     * This is separate from worker verificationStatus.
     */
    isVerified: {
      type: Boolean,
      default: false,
    },

    // ========================================================
    // PROFILE IMAGE
    // ========================================================

    profileImage: {
      type: String,
      trim: true,
      default: "",
    },

    // ========================================================
    // WORKER PROFILE
    // ========================================================

    /**
     * Only meaningful when:
     *
     * role === "worker"
     */
    workerProfile: {
      type: workerProfileSchema,
      default: undefined,
    },

    // ========================================================
    // ADMIN PROFILE
    // ========================================================

    /**
     * Only meaningful when:
     *
     * role === "admin"
     */
    adminProfile: {
      type: adminProfileSchema,
      default: undefined,
    },

    // ========================================================
    // LAST LOGIN
    // ========================================================

    lastLogin: {
      type: Date,
      default: null,
    },
  },

  // ==========================================================
  // AUTOMATIC CREATED_AT / UPDATED_AT
  // ==========================================================

  {
    timestamps: true,
  }
);

// ============================================================
// PASSWORD HASHING
// ============================================================
//
// Password is hashed automatically before saving.
//
// Plain password:
//     Test@12345
//
// Database:
//     $2b$10$xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
//
// ============================================================

userSchema.pre("save", async function (next) {
  try {
    // If password has not changed,
    // don't hash it again.
    if (!this.isModified("password")) {
      return next();
    }

    this.password = await bcrypt.hash(this.password, 10);

    next();
  } catch (error) {
    next(error);
  }
});

// ============================================================
// COMPARE PASSWORD
// ============================================================
//
// Used during login:
//
// const isMatch = await user.comparePassword(password);
//
// ============================================================

userSchema.methods.comparePassword = async function (
  candidatePassword
) {
  return bcrypt.compare(candidatePassword, this.password);
};

// ============================================================
// CHECK ROLE
// ============================================================

userSchema.methods.hasRole = function (role) {
  return this.role === role;
};

// ============================================================
// CHECK ANY ROLE
// ============================================================
//
// Example:
//
// user.hasAnyRole("admin", "super_admin")
//
// ============================================================

userSchema.methods.hasAnyRole = function (...roles) {
  return roles.includes(this.role);
};

// ============================================================
// CHECK ADMIN PERMISSION
// ============================================================

userSchema.methods.hasPermission = function (permission) {
  // Super admin automatically has every permission.
  if (this.role === "super_admin") {
    return true;
  }

  // Only admins have admin permissions.
  if (this.role !== "admin") {
    return false;
  }

  return (
    this.adminProfile?.permissions?.includes(permission) || false
  );
};

// ============================================================
// CHECK WORKER APPROVAL
// ============================================================

userSchema.methods.isApprovedWorker = function () {
  return (
    this.role === "worker" &&
    this.workerProfile?.verificationStatus === "approved"
  );
};

// ============================================================
// JSON TRANSFORM
// ============================================================
//
// Never send sensitive information to frontend.
//
// ============================================================

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.__v;

    return ret;
  },
});

// ============================================================
// INDEXES
// ============================================================

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1 });
userSchema.index({ isActive: 1 });
userSchema.index({ createdBy: 1 });

// Useful for worker searching later.
userSchema.index({
  role: 1,
  "workerProfile.city": 1,
  "workerProfile.verificationStatus": 1,
  "workerProfile.isAvailable": 1,
});

// ============================================================
// EXPORTS
// ============================================================

export const ROLE_HIERARCHY = ROLES;

export default mongoose.model("User", userSchema);