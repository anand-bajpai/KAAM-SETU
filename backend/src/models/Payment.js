import mongoose from "mongoose";

/**
 * ============================================================
 * PAYMENT MODEL — PHASE 5A
 * ============================================================
 *
 * One Payment document per booking payment attempt. Supports both
 * `cash` and `online` (Razorpay) through the SAME schema/status
 * machine — no separate collections/architectures per method.
 *
 * This phase covers payment infrastructure ONLY:
 *   - cash collection confirmation
 *   - online order creation + signature verification
 *
 * Worker earnings, wallet balances and cash settlement are still OUT
 * of scope here and belong to Phase 5B-2/5B-3 — this Payment document
 * remains the single source of truth for the financial breakdown
 * until then (no WorkerWallet/CommissionLedger introduced).
 *
 * SECURITY: this document intentionally has NO fields for card
 * numbers, CVV, OTPs, UPI PINs, bank credentials or gateway secrets.
 * Razorpay (or any gateway) is the system of record for that data —
 * we only ever persist gateway-issued, non-sensitive references
 * (order id / payment id / signature verification result).
 *
 * ------------------------------------------------------------
 * PHASE 5B-1 — COMMISSION ENGINE
 * ------------------------------------------------------------
 * commissionRate / commissionAmount / workerAmount / commissionStatus
 * are calculated exactly once per payment, ONLY by
 * services/commission.service.js, ONLY once paymentStatus === "paid"
 * (see that file for the formula, idempotency and rounding rules).
 * They are never accepted from the client (payment.controller.js
 * ignores any of these fields on incoming request bodies).
 * ============================================================
 */

const PAYMENT_METHODS = ["cash", "online"];

// pending -> processing -> paid
// processing -> failed
// pending -> cancelled
// paid -> refunded
const PAYMENT_STATUSES = ["pending", "processing", "paid", "failed", "cancelled", "refunded"];

// not_applicable -> commission not yet calculated (payment isn't paid yet)
// pending         -> calculated for an ONLINE payment; platform already
//                    holds the gross amount, nothing further owed by/to
//                    anyone in this phase (payout/settlement = later phases)
// due             -> calculated for a CASH payment; worker collected the
//                    full amount from the customer and now OWES the
//                    platform this commission (settlement = Phase 5B-3)
// settled         -> reserved for Phase 5B-3 (cash commission settlement).
//                    NEVER set by this phase's code.
const COMMISSION_STATUSES = ["not_applicable", "pending", "due", "settled"];

const paymentSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR" },

    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "pending", index: true },

    // Gateway-issued order id (Razorpay order_id) for online payments.
    // Not used for cash.
    gatewayOrderId: { type: String },

    // Gateway-issued payment id (Razorpay payment_id) once captured —
    // doubles as the general "transactionId" the spec calls for.
    transactionId: { type: String },

    paymentGateway: { type: String, default: undefined }, // e.g. "razorpay"

    paidAt: { type: Date },

    // Free-text reason, filled in on failure/cancellation for support/debugging.
    statusReason: { type: String, trim: true },

    // ---- PHASE 5B-1 — commission engine ----
    // The rate is copied here (not re-read from config) at calculation
    // time so a later change to PLATFORM_COMMISSION_PERCENT can never
    // alter this historical payment's numbers.
    commissionRate: { type: Number, default: 0, min: 0, max: 100 },
    commissionAmount: { type: Number, default: 0, min: 0 },
    workerAmount: { type: Number, default: 0, min: 0 },
    commissionStatus: {
      type: String,
      enum: COMMISSION_STATUSES,
      default: "not_applicable",
    },

    // ---- worker payout claim ----
    // Set (atomically, only while null) when this ONLINE payment's workerAmount
    // is included in a WorkerPayout. Missing on legacy documents, which
    // `{ payout: null }` queries match — so this is backward compatible.
    payout: { type: mongoose.Schema.Types.ObjectId, ref: "WorkerPayout", default: null, index: true },
  },
  { timestamps: true }
);

// One active (non-terminal-failed/cancelled) payment intent per booking is
// enforced at the controller level (not a hard unique index), since a
// failed online attempt should be retryable with a fresh Payment doc.
paymentSchema.index({ booking: 1, createdAt: -1 });
paymentSchema.index({ gatewayOrderId: 1 }, { sparse: true });
paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ worker: 1, createdAt: -1 });

// ---- PHASE 5B-4 — financial reports ----
// Every report aggregation $matches on paymentStatus="paid" first, then
// frequently narrows further by date (paidAt) — a compound index lets
// Mongo satisfy both in one index scan instead of a full collection scan
// filtered in memory. Deliberately compound (not just relying on the
// existing single-field `paymentStatus` index above), since a query
// planner can only use ONE index per query and this is the actual shape
// financial queries take (spec sections 6, 27, 28).
paymentSchema.index({ paymentStatus: 1, paidAt: -1 });
// Payment-method summary report groups by (paymentMethod, paymentStatus).
paymentSchema.index({ paymentMethod: 1, paymentStatus: 1 });
// Commission due/settled/outstanding totals filter on commissionStatus alone.
paymentSchema.index({ commissionStatus: 1 });

export const PAYMENT_METHODS_VALUES = PAYMENT_METHODS;
export const PAYMENT_STATUSES_VALUES = PAYMENT_STATUSES;
export const COMMISSION_STATUSES_VALUES = COMMISSION_STATUSES;

export default mongoose.model("Payment", paymentSchema);
