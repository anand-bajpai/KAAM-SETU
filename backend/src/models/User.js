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
  // PHASE 5B-3 — cash commission settlement. Kept alongside
  // "manage_payments" rather than folded into it: an admin who can see
  // payments should not automatically be able to move real money-owed
  // state (commissionStatus due -> settled) unless explicitly granted.
  "manage_settlements",
  // PHASE 5B-4 — financial reports/dashboard. Read-only, so kept as its
  // own permission distinct from "manage_settlements"/"manage_payments":
  // an admin can be trusted to VIEW financial numbers without also being
  // trusted to move money-owed state or touch payments directly.
  "view_financial_reports",
  // PHASE 9D — operational dashboard + analytics (KPIs, booking/worker/
  // complaint/payment analytics). Kept as its own permission for the
  // same reason "view_financial_reports" is separate from
  // "manage_settlements"/"manage_payments": viewing operational
  // numbers (booking counts, complaint counts, worker counts, etc.)
  // should not require every other manage_* permission an admin might
  // not have been granted yet. This dashboard is read-only (spec
  // section 19/37) — it never mutates anything — so a single
  // read-scoped permission is enough; it does NOT imply
  // view_financial_reports (the dashboard's payment/commission figures
  // are summarized totals only, not the detailed reports that
  // permission unlocks).
  "view_dashboard",
  // PHASE 10C-2 — audit log read access (list + detail). Its own
  // permission for the same reason "view_dashboard"/
  // "view_financial_reports" are separate from every manage_*
  // permission: viewing the audit trail is read-only and sensitive in
  // a different way (it can reveal OTHER admins' actions, not just
  // operational numbers), so it should never be implied by an
  // unrelated manage_* grant.
  "view_audit_logs",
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
// GEO POINT SCHEMA (PHASE 8)
// ============================================================
//
// Defined as its own sub-schema (rather than an inline object) so
// Mongoose never confuses the GeoJSON "type" field with its own
// type-shorthand convention — the same ambiguity the Mongoose docs
// warn about when nesting a field literally named "type".
//
// IMPORTANT: GeoJSON coordinate order is [longitude, latitude].
// ============================================================

const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["Point"],
      default: "Point",
    },
    coordinates: {
      type: [Number],
      default: undefined,
    },
  },
  { _id: false }
);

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
     * PHASE 8 — optional GeoJSON point for distance-based worker
     * search/matching. `city` above remains the primary/required
     * location signal and continues to work on its own; `location`
     * is an additive field only populated once a worker (or their
     * device, via "Use my location") supplies coordinates.
     *
     * IMPORTANT: GeoJSON coordinate order is [longitude, latitude],
     * NOT [latitude, longitude].
     *
     * `default: undefined` on both the subdocument and its
     * `coordinates` array means a worker with no coordinates simply
     * has no `location` field at all (rather than a Point with
     * `[0, 0]`) — the 2dsphere index below is sparse by nature and
     * will just skip these documents, so city-only workers are never
     * mistaken for being located at Null Island.
     */
    location: {
      type: geoPointSchema,
      default: undefined,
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
     * Average worker rating (Phase 7 — recalculated from the Review
     * collection whenever a review is created, edited, hidden, or
     * restored; see services/review.service.js. Never incremented
     * blindly — the Review collection is the source of truth).
     */
    rating: {
      type: Number,
      min: 0,
      max: 5,
      default: 0,
    },

    /**
     * Number of *visible* reviews backing `rating` above. Deliberately
     * separate from `completedJobs` below — a worker can have more
     * completed jobs than reviews, since leaving a review is optional.
     */
    reviewCount: {
      type: Number,
      min: 0,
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

    // Phone-only customers (authProvider "phone") start with just a mobile
    // number. They add name and email when they first book.
    name: {
      type: String,
      required: [function () { return this.authProvider !== "phone"; }, "Name is required"],
      trim: true,
      minlength: [2, "Name must contain at least 2 characters"],
      maxlength: [100, "Name cannot exceed 100 characters"],
    },

    // ========================================================
    // EMAIL
    // ========================================================

    email: {
      type: String,
      required: [function () { return this.authProvider !== "phone"; }, "Email is required"],
      // sparse: phone-only accounts have no email, and missing values must not collide.
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      // NOTE: no `index: true` here — the unique index is declared
      // explicitly via `userSchema.index({ email: 1 }, { unique: true })`
      // below. Declaring both caused a duplicate-index warning at
      // startup (PHASE 10E-4).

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
      // Phone-only accounts sign in with a one-time code, so they have no password.
      required: [function () { return this.authProvider !== "phone"; }, "Password is required"],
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
      // NOTE: no `index: true` here — see `userSchema.index({ role: 1 })`
      // below (PHASE 10E-4: removed duplicate-index warning).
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
      // NOTE: no `index: true` here — see
      // `userSchema.index({ createdBy: 1 })` below (PHASE 10E-4).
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
      // NOTE: no `index: true` here — see
      // `userSchema.index({ isActive: 1 })` below (PHASE 10E-4).
    },

    // ========================================================
    // EMAIL / ACCOUNT VERIFICATION
    // ========================================================

    /**
     * General account verification.
     *
     * This is separate from worker verificationStatus.
     *
     * PHASE 10B: this IS the "emailVerified" flag. Reused rather than
     * adding a second, parallel `emailVerified` boolean — this field
     * already meant exactly that (see comment above) and nothing in
     * the codebase used it for anything else, so introducing a
     * duplicate would just create two sources of truth for the same
     * fact. Flipped to `true` by POST /auth/verify-email.
     */
    isVerified: {
      type: Boolean,
      default: false,
    },

    // ========================================================
    // GOOGLE SIGN-IN
    // ========================================================
    //
    // `googleId` is Google's stable account id (the ID token's `sub`).
    // Google-created accounts still get a random, unguessable password
    // (the `password` field is required) — the person never sees it
    // and can set their own via "Forgot password" if they ever want
    // email+password login too.
    // ========================================================

    googleId: {
      type: String,
      default: undefined,
      trim: true,
      // unique + sparse index declared below with the other indexes
    },

    authProvider: {
      type: String,
      enum: ["local", "google", "phone"],
      default: "local",
    },

    // ========================================================
    // EMAIL VERIFICATION OTP — PHASE 10B
    // ========================================================
    //
    // A 6-digit OTP is emailed on registration (and on
    // POST /auth/resend-verification). Only the SHA-256 hash of the
    // OTP is ever stored — see src/utils/tokens.js. Shared with
    // password-reset in *shape* only; `otpPurpose` keeps the two
    // uses from ever being cross-redeemed (an email-verification OTP
    // cannot be replayed against a password-reset check, and vice
    // versa, even if somehow both were outstanding at once).
    // ========================================================

    otpHash: {
      type: String,
      default: null,
      select: false,
    },

    otpExpires: {
      type: Date,
      default: null,
      select: false,
    },

    otpPurpose: {
      type: String,
      enum: ["email_verification", "password_reset"],
      default: null,
      select: false,
    },

    /**
     * Failed verification attempts against the CURRENT otpHash.
     * Reset to 0 every time a fresh OTP is generated. Once this hits
     * OTP_MAX_ATTEMPTS (see auth.controller.js) the OTP is invalidated
     * outright, forcing a resend rather than allowing unlimited guesses.
     */
    otpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },

    // ========================================================
    // PASSWORD RESET TOKEN — PHASE 10B
    // ========================================================
    //
    // A cryptographically random token (crypto.randomBytes) is sent
    // ONLY in the reset-password email link. Only its SHA-256 hash is
    // ever persisted, mirroring the OTP fields above — see
    // src/utils/tokens.js.
    // ========================================================

    passwordResetTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    // Access tokens issued before this instant are revoked (see utils/tokens.js).
    tokensValidAfter: { type: Date, default: null },

    // Account lockout after repeated failed sign-ins (utils/loginLockout.js).
    failedLoginCount: { type: Number, default: 0, min: 0 },
    lockedUntil: { type: Date, default: null },

    passwordResetExpires: {
      type: Date,
      default: null,
      select: false,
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

// email's unique index is already created by `unique: true` on the
// field above — no separate `userSchema.index({ email: 1 })` needed
// (removing it fixed a duplicate-index warning at startup, PHASE 10E-4).
userSchema.index({ role: 1 });
// Google sign-in: one account per Google id (sparse = local accounts have none)
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ isActive: 1 });
userSchema.index({ createdBy: 1 });

// Useful for worker searching later.
userSchema.index({
  role: 1,
  "workerProfile.city": 1,
  "workerProfile.verificationStatus": 1,
  "workerProfile.isAvailable": 1,
});

// PHASE 8 — geospatial index for distance-based worker search/matching
// ($geoNear / $near queries against workerProfile.location). Sparse by
// nature for 2dsphere indexes: documents with no `location` field are
// simply excluded from the index rather than indexed as [0, 0], so
// city-only workers are unaffected and city-based search/filtering
// above continues to work exactly as before.
userSchema.index({ "workerProfile.location": "2dsphere" });

// ============================================================
// EXPORTS
// ============================================================

export const ROLE_HIERARCHY = ROLES;

export default mongoose.model("User", userSchema);