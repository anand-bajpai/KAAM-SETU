import mongoose from "mongoose";

/**
 * ============================================================
 * WORKER PAYOUT MODEL
 * ============================================================
 *
 * Records the platform paying a worker the net earnings (Payment.workerAmount)
 * for ONLINE payments the platform collected on the worker's behalf.
 * (Cash payments are the reverse direction — the worker holds the cash and
 * owes commission — and stay in CommissionSettlement.)
 *
 * Lifecycle:  pending -> completed   (admin records the transfer + reference)
 *             pending -> cancelled   (claimed payments are released)
 *
 * Money fields are a snapshot taken at creation and are never recalculated:
 *   grossAmount   sum of Payment.amount            (customer paid)
 *   commissionAmount sum of Payment.commissionAmount (platform cut)
 *   workerAmount  sum of Payment.workerAmount      (worker's share)
 *   adjustmentAmount  admin deduction/tax (>= 0, <= workerAmount)
 *   netAmount     workerAmount - adjustmentAmount  (what is actually paid, >= 0)
 * ============================================================
 */

const PAYOUT_STATUSES = ["pending", "completed", "cancelled"];

const workerPayoutSchema = new mongoose.Schema(
  {
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    payments: [{ type: mongoose.Schema.Types.ObjectId, ref: "Payment" }],
    paymentCount: { type: Number, required: true, min: 1 },
    // Distinct booking cities of the included payments, snapshotted at creation
    // so admin city-scope checks/filters never need a join.
    cities: [{ type: String }],

    grossAmount: { type: Number, required: true, min: 0 },
    commissionAmount: { type: Number, required: true, min: 0 },
    workerAmount: { type: Number, required: true, min: 0 },
    adjustmentAmount: { type: Number, default: 0, min: 0 },
    adjustmentReason: { type: String, trim: true, maxlength: 300, default: "" },
    netAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR" },

    status: { type: String, enum: PAYOUT_STATUSES, default: "pending", index: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    completedAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 300 },

    // Bank/UPI transfer reference. Unique when present so the same transfer
    // reference can never be recorded against two payouts.
    reference: { type: String, trim: true, maxlength: 200 },
    notes: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: true }
);

workerPayoutSchema.index({ status: 1, createdAt: -1 });
workerPayoutSchema.index({ worker: 1, createdAt: -1 });
workerPayoutSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: "string" }, status: "completed" } }
);

export const PAYOUT_STATUSES_VALUES = PAYOUT_STATUSES;
export default mongoose.model("WorkerPayout", workerPayoutSchema);
