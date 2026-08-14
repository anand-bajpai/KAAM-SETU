import mongoose from "mongoose";

/**
 * ============================================================
 * KAAMSETU — CATEGORY MODEL (PHASE 9A)
 * ============================================================
 *
 * Top-level service category (e.g. "Electrician", "Plumbing").
 * Services (see models/Service.js) reference a Category by _id.
 *
 * IMPORTANT — coexists with the pre-existing STRING category system:
 * `workerProfile.categories` (User.js) and `Booking.category` already
 * store free-text category names (e.g. "electrician") and are used
 * throughout worker search/matching (services/workerSearch.service.js,
 * services/workerMatching.service.js) and booking creation
 * (booking.controller.js). This Category collection is additive — it
 * gives admins a managed, canonical list of categories for the new
 * Service catalog — and does NOT replace or migrate that string-based
 * system. See services/service.service.js / category.service.js for
 * the compatibility notes on how the two relate.
 *
 * Never hard-deleted — see `isActive` below — so a Service or any
 * historical reference to a Category never dangles.
 */

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      trim: true,
      maxlength: [100, "Category name cannot exceed 100 characters"],
    },

    /**
     * URL-safe unique identifier, derived from `name` at creation time
     * (see services/category.service.js#slugify). Not client-supplied.
     */
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },

    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },

    /**
     * Optional icon identifier/URL for frontend display. Free-form —
     * the frontend decides how to interpret it (icon name, emoji, URL).
     */
    icon: {
      type: String,
      trim: true,
      default: "",
    },

    /**
     * Soft deactivation flag. A deactivated category must not appear in
     * normal user browsing/search, but is never hard-deleted so that
     * Services and historical Bookings referencing it remain valid.
     */
    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

categorySchema.index({ slug: 1 }, { unique: true });
categorySchema.index({ isActive: 1 });

export default mongoose.model("Category", categorySchema);
