import mongoose from "mongoose";
import bcrypt from "bcryptjs";

/**
 * Single User model shared by every role in the hierarchy:
 *
 *   super_admin → full platform control, can create/remove admins
 *   admin       → manages workers + users within their scope
 *   worker      → service provider (electrician, plumber, etc.)
 *   user        → customer who books services
 *
 * We keep one collection with a `role` field instead of separate
 * models — simpler auth/login logic, and a person's role can change
 * (e.g. user -> worker) without moving documents between collections.
 * Role-specific fields (worker's skills, admin's permissions) are
 * grouped in their own sub-objects so the schema stays readable.
 */

const ROLES = ["super_admin", "admin", "worker", "user"];

const workerProfileSchema = new mongoose.Schema(
  {
    categories: [{ type: String }], // e.g. ["electrician", "ac-repair"]
    city: { type: String },
    isVerified: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },
    rating: { type: Number, default: 0 },
    completedJobs: { type: Number, default: 0 },
  },
  { _id: false }
);

const adminProfileSchema = new mongoose.Schema(
  {
    // Scope an admin can manage — e.g. specific cities. Empty/["*"]
    // convention can mean "all cities" if you need that later.
    managedCities: [{ type: String }],
    permissions: [{ type: String }], // e.g. ["manage_workers", "manage_bookings"]
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, trim: true },
    password: { type: String, required: true, minlength: 8, select: false },

    role: { type: String, enum: ROLES, default: "user" },

    // Who created this account — mainly relevant for admin/worker
    // accounts created by a super_admin/admin rather than self-registered.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    isActive: { type: Boolean, default: true },

    workerProfile: { type: workerProfileSchema, default: () => ({}) },
    adminProfile: { type: adminProfileSchema, default: () => ({}) },
  },
  { timestamps: true }
);

// --- Hash password before save ---
userSchema.pre("save", async function hashPassword(next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

// --- Instance method to compare password on login ---
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

// --- Hide sensitive fields when converting to JSON ---
userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
  },
});

export const ROLE_HIERARCHY = ROLES;
export default mongoose.model("User", userSchema);
