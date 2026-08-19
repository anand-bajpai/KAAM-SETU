import mongoose from "mongoose";

/**
 * ============================================================
 * COMPLAINT MODEL — PHASE 9C
 * ============================================================
 *
 * A complaint/dispute always traces back to exactly one Booking — this
 * is what makes ownership/scope enforcement possible without trusting
 * anything the client sends (same principle as Review.booking, see
 * models/Review.js). `user` and `worker` below are DENORMALIZED
 * straight from that booking at creation time (never taken from the
 * request body — see services/complaint.service.js#createComplaint),
 * purely so complaint list/detail views and admin filters don't need a
 * second query just to know who's involved. Booking remains the
 * source of truth for who the customer/worker actually are.
 *
 * A complaint can be filed by EITHER the customer or the assigned
 * worker on that booking (spec sections 6-8) — `raisedBy`/`raisedByRole`
 * record who actually opened it, while `user`/`worker` always stay
 * booking-derived so "the customer on this complaint" and "the worker
 * on this complaint" are unambiguous regardless of who filed it.
 *
 * `city` is likewise denormalized from `booking.city` at creation time
 * (never trusted from the client — spec section 13) so admin
 * managedCities scoping can filter directly on the Complaint collection
 * without an extra Booking lookup per row.
 */

const CATEGORIES = ["booking", "worker", "service", "payment", "technical", "other"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const STATUSES = ["open", "in_review", "waiting_for_user", "waiting_for_worker", "resolved", "closed"];
const RAISED_BY_ROLES = ["user", "worker"];

const complaintSchema = new mongoose.Schema(
  {
    // Booking-derived customer/worker — see file header. Never written
    // from anything other than the linked booking's own fields.
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, index: true },

    // Who actually filed this complaint — the customer or the worker on
    // the same booking. Always one of `user`/`worker` above; enforced in
    // services/complaint.service.js, never trusted from the client.
    raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    raisedByRole: { type: String, enum: RAISED_BY_ROLES, required: true },

    // City the underlying booking took place in — denormalized from
    // booking.city at creation time (spec section 13). Powers admin
    // managedCities scoping without a Booking lookup per list row.
    city: { type: String, required: true },

    subject: {
      type: String,
      required: [true, "subject is required"],
      trim: true,
      minlength: [3, "subject must contain at least 3 characters"],
      maxlength: [150, "subject cannot exceed 150 characters"],
    },

    description: {
      type: String,
      required: [true, "description is required"],
      trim: true,
      minlength: [10, "description must contain at least 10 characters"],
      maxlength: [2000, "description cannot exceed 2000 characters"],
    },

    category: {
      type: String,
      enum: { values: CATEGORIES, message: "Invalid complaint category" },
      required: true,
    },

    priority: {
      type: String,
      enum: { values: PRIORITIES, message: "Invalid complaint priority" },
      default: "medium",
    },

    status: {
      type: String,
      enum: { values: STATUSES, message: "Invalid complaint status" },
      default: "open",
      index: true,
    },

    // Admin (or super_admin) currently working this complaint. Null
    // until an admin with manage_complaints explicitly assigns it (or
    // self-assigns) — see services/complaint.service.js#assignComplaint.
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },

    // Free-text resolution note, only ever written alongside status ->
    // "resolved" (see services/complaint.service.js#resolveComplaint).
    // Never fabricated as a side effect of any other write.
    resolution: { type: String, trim: true, maxlength: 2000, default: "" },

    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// GET /complaints/me — a customer's own complaint history, newest first.
complaintSchema.index({ user: 1, createdAt: -1 });
// GET /complaints/me for a worker, and worker-scoped access checks.
complaintSchema.index({ worker: 1, createdAt: -1 });
// Duplicate-open-complaint guard (spec section 9) + booking-scoped lookups.
complaintSchema.index({ booking: 1, category: 1, status: 1 });
// GET /admin/complaints — admins commonly filter by city (scope) +
// status + priority together, newest first; a single compound index
// covers that shape instead of an in-memory sort on top of a scan,
// same reasoning as Booking's { city, status, createdAt } index.
complaintSchema.index({ city: 1, status: 1, priority: 1, createdAt: -1 });
// "My assigned queue" for a given admin.
complaintSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });

// PHASE 9D — super_admin complaint analytics (spec section 16) runs the
// same status+priority breakdown GLOBALLY, i.e. without the `city`
// equality the compound index above requires as its prefix to be
// useful. This narrower index covers that global-scope case; the
// city-scoped index above is untouched and still serves every
// admin-scoped complaint query exactly as before.
complaintSchema.index({ status: 1, priority: 1, createdAt: -1 });

export const COMPLAINT_CATEGORIES = CATEGORIES;
export const COMPLAINT_PRIORITIES = PRIORITIES;
export const COMPLAINT_STATUSES = STATUSES;
export const COMPLAINT_RAISED_BY_ROLES = RAISED_BY_ROLES;

export default mongoose.model("Complaint", complaintSchema);
