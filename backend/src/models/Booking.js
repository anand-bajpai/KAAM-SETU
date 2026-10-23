import mongoose from "mongoose";

/**
 * A single booking request from a customer (user) to a service
 * provider (worker). Status moves through a fixed lifecycle:
 *
 *   pending → accepted → in_progress → completed
 *           ↘ rejected
 *   pending/accepted → cancelled  (customer can back out before work starts)
 */

const STATUSES = ["pending", "accepted", "rejected", "in_progress", "completed", "cancelled"];

// Mirrors Payment.js's own enums (see models/Payment.js) — kept in sync
// manually since Booking only stores a denormalized summary of whatever
// the linked Payment document says. Payment is always the source of
// truth; these fields exist purely so booking list/detail views don't
// need a second query just to show payment status.
const PAYMENT_METHODS = ["cash", "online"];
const PAYMENT_STATUSES = ["pending", "processing", "paid", "failed", "cancelled", "refunded"];

const bookingSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    category: { type: String, required: true }, // e.g. "electrician"
    description: { type: String, trim: true },
    address: { type: String, required: true },
    city: { type: String, required: true },

    scheduledFor: { type: Date }, // when the customer wants the worker to arrive

    status: { type: String, enum: STATUSES, default: "pending" },

    // Set once the worker/admin has priced the job.
    price: { type: Number },

    // ------------------------------------------------------------
    // PAYMENT SUMMARY (Phase 5A) — denormalized from Payment.js.
    // Written ONLY by controllers/payment.controller.js, never
    // directly by booking.controller.js. Commission/earnings fields
    // deliberately do not exist here — that's Phase 5B.
    // ------------------------------------------------------------
    paymentMethod: { type: String, enum: PAYMENT_METHODS },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "pending" },
    paymentId: { type: mongoose.Schema.Types.ObjectId, ref: "Payment" },
    totalAmount: { type: Number },

    // Free-text reason, filled in when a worker rejects or a user cancels.
    statusReason: { type: String, trim: true },

    // Quick job: the customer used "Get instant service". The assigned worker
    // gets a ring alert, and the request can be accepted only until
    // quickJobExpiresAt. Ordinary bookings leave both fields unset.
    quickJob: { type: Boolean, default: false },
    quickJobExpiresAt: { type: Date, default: undefined },

    completedAt: { type: Date },

    // ------------------------------------------------------------
    // PHASE 9B — admin booking operations. Deliberately minimal per
    // spec: no separate assignment/status-history collection is
    // introduced here (that belongs to a later, dedicated audit-log
    // phase). This single field just records who last performed an
    // administrative write (assign/reassign worker, admin cancel) on
    // this booking — `updatedAt` (from `timestamps` below) already
    // covers when. Left untouched by ordinary user/worker actions
    // (accept/reject/start/complete/cancel) — those already have their
    // own implicit actor (the booking's own user/worker).
    // ------------------------------------------------------------
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // Short-lived payment-creation lease (see payment.controller.js —
    // acquirePaymentLease). Null when free; expires on its own.
    paymentLeaseUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

bookingSchema.index({ worker: 1, status: 1 });
bookingSchema.index({ user: 1, status: 1 });

// PHASE 9B — admin booking list/search (GET /admin/bookings). Admin
// queries commonly filter by city (scope) + status together and sort
// by newest first, so a compound index on exactly that shape avoids
// an in-memory sort on top of a collection scan. `status` and
// `createdAt` alone are not indexed separately since every existing
// query already goes through either this compound index or the
// worker/user-scoped ones above — an extra single-field index on each
// would just be redundant with no query it uniquely serves.
bookingSchema.index({ city: 1, status: 1, createdAt: -1 });

// PHASE 9D — super_admin operational dashboard/analytics runs the same
// status+createdAt shaped queries (status breakdown, booking trend)
// but WITHOUT a city filter (global scope, spec section 4/5). The
// compound index above starts with `city`, so it can't be used
// efficiently once city is absent from the query — this narrower
// index covers exactly that global-scope case without duplicating the
// city-scoped one above (still used as-is for every admin/city-scoped
// query, e.g. adminBooking.service.js).
bookingSchema.index({ status: 1, createdAt: -1 });

export const BOOKING_STATUSES = STATUSES;
export default mongoose.model("Booking", bookingSchema);
