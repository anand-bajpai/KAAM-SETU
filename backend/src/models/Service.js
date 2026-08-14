import mongoose from "mongoose";

/**
 * ============================================================
 * KAAMSETU — SERVICE MODEL (PHASE 9A)
 * ============================================================
 *
 * A bookable service offering (e.g. "Ceiling Fan Installation") that
 * belongs to a Category (models/Category.js) by reference.
 *
 * This is a separate, additive catalog on top of the pre-existing
 * string-based `Booking.category` / `workerProfile.categories` system —
 * see the note in models/Category.js. Booking/worker matching continue
 * to run on the string category exactly as before; nothing here changes
 * that flow. See services/service.service.js for how the two are kept
 * in sync at read time.
 *
 * Never hard-deleted — see `isActive` below — so historical bookings
 * that reference a service (directly, or via its category name) remain
 * valid even after the service is retired from active use.
 */

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Service name is required"],
      trim: true,
      maxlength: [150, "Service name cannot exceed 150 characters"],
    },

    /**
     * URL-safe unique identifier, derived from `name` at creation time
     * (see services/service.service.js#slugify). Not client-supplied.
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
      maxlength: [2000, "Description cannot exceed 2000 characters"],
    },

    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "category is required"],
    },

    /**
     * Starting/base price for this service. Workers/admins may still
     * price individual bookings separately (Booking.price, Phase 5A) —
     * this is a catalog reference price only, not a booking charge.
     */
    basePrice: {
      type: Number,
      required: [true, "basePrice is required"],
      min: [0, "basePrice must be >= 0"],
    },

    /**
     * Soft deactivation flag. A deactivated service must not appear in
     * normal user browsing/booking selection, but is never hard-deleted
     * so historical bookings remain valid.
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

serviceSchema.index({ slug: 1 }, { unique: true });
serviceSchema.index({ isActive: 1 });
serviceSchema.index({ category: 1 });

export default mongoose.model("Service", serviceSchema);
