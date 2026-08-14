import mongoose from "mongoose";

/**
 * ============================================================
 * COMMISSION SETTLEMENT MODEL — PHASE 5B-3
 * ============================================================
 *
 * Records the platform's collection of commission owed on CASH
 * payments (see services/commission.service.js — Payment.commissionStatus
 * moves "due" -> "settled" only through this flow, never directly).
 *
 * This is NOT a general financial ledger/wallet — it is a narrow
 * settlement-history record scoped to exactly one thing: "when was
 * the platform's cut of a cash job collected, and by whom". Payment
 * remains the single source of truth for the money breakdown itself
 * (amount/commissionRate/commissionAmount/workerAmount) — this model
 * never duplicates or recalculates those, it only references the
 * Payment and copies the commissionAmount at the moment of settlement
 * for a durable audit trail even if the Payment were ever changed.
 *
 * One settlement document is created per successful settlement call.
 * Idempotency (spec section 10/11) is enforced two ways:
 *   1. services/settlement.service.js checks Payment.commissionStatus
 *      before ever attempting a write.
 *   2. A partial unique index below guarantees, at the database level,
 *      that at most one "completed" settlement can ever exist for a
 *      given payment — even under a race between two concurrent
 *      requests for the same paymentId.
 * ============================================================
 */

const SETTLEMENT_STATUSES = ["pending", "completed", "cancelled"];

const commissionSettlementSchema = new mongoose.Schema(
  {
    // Indexed via the partial unique index below (not `index: true`
    // here, to avoid declaring the same index twice).
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
    },

    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Always copied from payment.commissionAmount at settlement time —
    // never accepted from the client (see settlement.service.js).
    amount: { type: Number, required: true, min: 0 },

    status: {
      type: String,
      enum: SETTLEMENT_STATUSES,
      default: "completed",
    },

    // Authorized platform staff (admin/super_admin) who performed the
    // settlement — always req.user._id, never a client-supplied value.
    settledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    settledAt: { type: Date, required: true },

    // Optional free-text note the settling admin can attach, e.g.
    // "Cash commission collected at branch office".
    notes: { type: String, trim: true, maxlength: 500, default: "" },

    // Optional external/manual reference (receipt number, bank
    // reference, etc.) — not required, not validated against any
    // gateway since cash settlement has no payment gateway involved.
    reference: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

// Database-level idempotency guard (spec section 11): at most one
// "completed" settlement can ever exist per payment. Partial (not a
// plain unique index on `payment`) so a possible future "cancelled"
// settlement doesn't permanently block a fresh completed one — but a
// second COMPLETED settlement for the same payment is impossible.
commissionSettlementSchema.index(
  { payment: 1 },
  { unique: true, partialFilterExpression: { status: "completed" } }
);

// Powers GET /settlements/commission history: filter by status/date,
// sorted newest-first, without a full collection scan.
commissionSettlementSchema.index({ status: 1, settledAt: -1 });
commissionSettlementSchema.index({ worker: 1, settledAt: -1 });

export const SETTLEMENT_STATUSES_VALUES = SETTLEMENT_STATUSES;
export default mongoose.model("CommissionSettlement", commissionSettlementSchema);
