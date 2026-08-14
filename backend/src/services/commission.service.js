import User from "../models/User.js";
import { getPlatformCommissionRate } from "../config/commission.js";
import { computeCommissionBreakdown } from "../utils/money.js";

/**
 * ============================================================
 * COMMISSION SERVICE — PHASE 5B-1
 * ============================================================
 *
 * The ONLY place commission math happens. Every payment-becomes-paid
 * path — Razorpay signature verification, the Razorpay webhook, and
 * worker cash-collection confirmation — calls the SAME function here
 * instead of each computing/storing the breakdown itself, so the
 * formula, rounding and status rules can never drift between call
 * sites (spec sections 4, 6, 14).
 *
 * This service never fetches a Payment by id and never starts,
 * commits or aborts a transaction — it operates on an
 * already-loaded Payment document the caller passed in, and, if
 * given one, reuses the caller's own transaction `session` so the
 * commission write can land atomically with whatever else that
 * caller is already saving (payment status, paidAt, transactionId…).
 * ============================================================
 */

/**
 * Thrown for any condition that means commission genuinely cannot be
 * calculated (payment not paid yet, no worker on the payment, worker
 * no longer exists). Controllers can catch this, log it via the
 * existing console logging, and decide how to respond — this service
 * itself never talks to the network layer.
 */
export class CommissionError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "CommissionError";
    this.statusCode = statusCode;
  }
}

/**
 * A payment is considered "already calculated" the moment its
 * commissionStatus has moved off the schema default ("not_applicable"),
 * which only ever happens inside this function — so commissionStatus
 * alone is the authoritative idempotency signal.
 *
 * Deliberately NOT also checking commissionAmount/workerAmount > 0: those
 * fields must never be trusted as a "calculation already happened" signal,
 * since that would let a stray/spoofed non-zero value on the field (e.g.
 * something a caller mistakenly copied from request input) short-circuit
 * a real calculation and persist the spoofed number untouched.
 */
function isAlreadyCalculated(payment) {
  return payment.commissionStatus !== "not_applicable";
}

/**
 * Calculates commission for a payment and stores the breakdown on it.
 *
 * Responsibilities (spec section 4):
 *   1. payment exists           -> caller must pass an already-loaded doc
 *   2. paymentStatus === "paid" -> enforced below, else CommissionError
 *   3. worker exists            -> re-verified against the User collection
 *   4. idempotent                -> already-calculated payments short-circuit
 *   5-7. rate, commissionAmount, workerAmount -> via one shared formula
 *   8. values stored on the Payment document
 *   9. the (possibly-updated) payment is returned
 *
 * @param {import("mongoose").Document} payment - an already-loaded Payment document
 * @param {object} [options]
 * @param {import("mongoose").ClientSession|null} [options.session] - the caller's own transaction session, reused as-is; never created/committed/aborted here
 * @param {boolean} [options.skipSave=false] - when true, only mutates the in-memory document; the caller is responsible for persisting it (useful when the caller is about to call payment.save() anyway for other fields, so everything lands in one write)
 * @returns {Promise<import("mongoose").Document>} the same payment document, with commission fields applied (or already-applied values left untouched)
 */
export async function calculateAndApplyCommission(payment, options = {}) {
  const { session = null, skipSave = false } = options;

  // ---- 1. payment must exist ----
  if (!payment || !payment._id) {
    throw new CommissionError("Commission calculation requires an already-loaded payment document");
  }

  // ---- 2. only a "paid" payment ever gets a commission ----
  if (payment.paymentStatus !== "paid") {
    throw new CommissionError(
      `Commission can only be calculated for a paid payment (payment ${payment._id} is '${payment.paymentStatus}')`
    );
  }

  // ---- 4. idempotency — one commission calculation per payment, ever ----
  // Must run before the worker re-check below: a duplicate webhook/verify
  // delivery for an already-settled-fine payment should be a silent no-op,
  // not an error, even if something about the worker reference changed since.
  if (isAlreadyCalculated(payment)) {
    return payment;
  }

  // ---- 3. worker must exist and actually be a worker ----
  if (!payment.worker) {
    throw new CommissionError(
      `Payment ${payment._id} has no worker reference — cannot calculate a worker amount`,
      422
    );
  }

  const workerQuery = User.exists({ _id: payment.worker, role: "worker" });
  if (session) workerQuery.session(session);
  const workerExists = await workerQuery;

  if (!workerExists) {
    throw new CommissionError(
      `Payment ${payment._id} references a worker that no longer exists`,
      422
    );
  }

  // ---- 5/6/7. rate + formula, via the one centralized calculation ----
  // Rate is read from config NOW and copied onto the document — a later
  // change to PLATFORM_COMMISSION_PERCENT will never alter this payment's
  // stored numbers (spec section 7 — historical commission rate).
  const commissionRate = getPlatformCommissionRate();
  const { commissionAmount, workerAmount } = computeCommissionBreakdown(payment.amount, commissionRate);

  // ---- 8. store the breakdown on the Payment document ----
  payment.commissionRate = commissionRate;
  payment.commissionAmount = commissionAmount;
  payment.workerAmount = workerAmount;
  // Cash: worker already holds the full amount, so the commission is a
  // debt owed TO the platform ("due"). Online: the platform already holds
  // the full amount, so nothing is owed by anyone yet in this phase — the
  // breakdown is just recorded ("pending"), NOT settled (spec section 11 —
  // do not invent a fake "settled" state).
  payment.commissionStatus = payment.paymentMethod === "cash" ? "due" : "pending";

  if (!skipSave) {
    await payment.save({ session: session || undefined });
  }

  // ---- 9. return the updated payment ----
  return payment;
}

export default { calculateAndApplyCommission, CommissionError };
