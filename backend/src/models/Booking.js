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

    // Free-text reason, filled in when a worker rejects or a user cancels.
    statusReason: { type: String, trim: true },

    completedAt: { type: Date },
  },
  { timestamps: true }
);

bookingSchema.index({ worker: 1, status: 1 });
bookingSchema.index({ user: 1, status: 1 });

export const BOOKING_STATUSES = STATUSES;
export default mongoose.model("Booking", bookingSchema);
