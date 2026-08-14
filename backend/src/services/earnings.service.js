import mongoose from "mongoose";
import Payment, { PAYMENT_METHODS_VALUES } from "../models/Payment.js";
import { roundMoney } from "../utils/money.js";

/**
 * ============================================================
 * EARNINGS SERVICE — PHASE 5B-2
 * ============================================================
 *
 * Worker earnings are NOT a separate collection/model — the Payment
 * documents written by Phase 5A (payment lifecycle) and Phase 5B-1
 * (commission engine, which already stores commissionRate/
 * commissionAmount/workerAmount per payment) remain the single
 * source of truth. This service only ever reads Payment, via
 * aggregation/queries — it never writes to it.
 *
 * Only paymentStatus === "paid" payments are ever counted. That
 * naturally excludes pending/processing/failed/cancelled AND
 * refunded — refunded payments move OFF "paid" onto "refunded" (see
 * models/Payment.js), so they simply fall out of the $match below;
 * nothing here needs to special-case "refunded" separately, and no
 * historical Payment record is ever deleted or altered.
 * ============================================================
 */

export class EarningsError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "EarningsError";
    this.statusCode = statusCode;
  }
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * GET /earnings/me — one worker's lifetime totals, computed entirely
 * in MongoDB (no fetch-all-and-sum-in-JS) via a single $match + $group.
 */
export async function getWorkerEarnings(workerId) {
  const [result] = await Payment.aggregate([
    {
      $match: {
        worker: new mongoose.Types.ObjectId(workerId),
        paymentStatus: "paid",
      },
    },
    {
      $group: {
        _id: null,
        totalGross: { $sum: "$amount" },
        totalCommission: { $sum: "$commissionAmount" },
        totalEarnings: { $sum: "$workerAmount" },
        paidJobs: { $sum: 1 },
      },
    },
  ]);

  return {
    totalGross: roundMoney(result?.totalGross || 0),
    totalCommission: roundMoney(result?.totalCommission || 0),
    totalEarnings: roundMoney(result?.totalEarnings || 0),
    paidJobs: result?.paidJobs || 0,
  };
}

/**
 * Clamps/normalizes page + limit. Never trusts the client for anything
 * beyond "which page, how many" — page < 1 or a non-numeric value
 * silently falls back to a sane default rather than erroring, since
 * pagination inputs are a UX nicety, not a security boundary.
 */
function parsePagination({ page, limit }) {
  let parsedPage = parseInt(page, 10);
  let parsedLimit = parseInt(limit, 10);

  if (!Number.isInteger(parsedPage) || parsedPage < 1) parsedPage = DEFAULT_PAGE;
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1) parsedLimit = DEFAULT_LIMIT;
  if (parsedLimit > MAX_LIMIT) parsedLimit = MAX_LIMIT;

  return { page: parsedPage, limit: parsedLimit };
}

/**
 * Parses a `from`/`to` query date. `endOfDay` pushes a date-only string
 * (e.g. "2026-08-13") to the last instant of that day so a `to` bound is
 * inclusive of the whole day, matching how a worker reading "from Aug 1
 * to Aug 13" would expect the 13th itself to be included.
 */
function parseFilterDate(value, { label, endOfDay = false }) {
  if (value === undefined || value === null || value === "") return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new EarningsError(`Invalid '${label}' date`);
  }

  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

/**
 * GET /earnings/history — paginated, filterable payment-level history
 * for one worker. Validates every filter before it ever reaches the
 * query (spec section 8/9) instead of letting Mongo silently return
 * nothing for a malformed filter.
 */
export async function getWorkerEarningsHistory(workerId, filters = {}) {
  const { page, limit } = parsePagination(filters);

  const match = {
    worker: new mongoose.Types.ObjectId(workerId),
    paymentStatus: "paid",
  };

  if (filters.paymentMethod) {
    if (!PAYMENT_METHODS_VALUES.includes(filters.paymentMethod)) {
      throw new EarningsError(`paymentMethod must be one of: ${PAYMENT_METHODS_VALUES.join(", ")}`);
    }
    match.paymentMethod = filters.paymentMethod;
  }

  const from = parseFilterDate(filters.from, { label: "from" });
  const to = parseFilterDate(filters.to, { label: "to", endOfDay: true });

  if (from && to && from > to) {
    throw new EarningsError("'from' date must not be after 'to' date");
  }

  if (from || to) {
    match.paidAt = {};
    if (from) match.paidAt.$gte = from;
    if (to) match.paidAt.$lte = to;
  }

  const total = await Payment.countDocuments(match);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  const payments = await Payment.find(match)
    .select(
      "amount commissionRate commissionAmount workerAmount paymentMethod paymentStatus commissionStatus paidAt booking"
    )
    .populate("booking", "category city scheduledFor")
    .sort({ paidAt: -1, createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const earnings = payments.map((payment) => ({
    paymentId: payment._id,
    bookingId: payment.booking?._id || payment.booking,
    booking: payment.booking?.category
      ? {
          category: payment.booking.category,
          city: payment.booking.city,
          scheduledFor: payment.booking.scheduledFor,
        }
      : undefined,
    amount: payment.amount,
    commissionRate: payment.commissionRate,
    commissionAmount: payment.commissionAmount,
    workerAmount: payment.workerAmount,
    paymentMethod: payment.paymentMethod,
    paymentStatus: payment.paymentStatus,
    commissionStatus: payment.commissionStatus,
    paidAt: payment.paidAt,
  }));

  return { earnings, pagination: { page, limit, total, totalPages } };
}

export default { getWorkerEarnings, getWorkerEarningsHistory, EarningsError };
