import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import CommissionSettlement, { SETTLEMENT_STATUSES_VALUES } from "../models/CommissionSettlement.js";
import { canManageCity } from "../utils/scope.js";
import { withTransaction } from "../utils/withTransaction.js";

/**
 * ============================================================
 * SETTLEMENT SERVICE — PHASE 5B-3
 * ============================================================
 *
 * The ONLY place cash-commission settlement logic lives. Mirrors the
 * shape of services/commission.service.js and services/earnings.service.js:
 * controllers just validate the HTTP-level request and shape the
 * response, all business rules live here.
 * ============================================================
 */

export class SettlementError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "SettlementError";
    this.statusCode = statusCode;
  }
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * ------------------------------------------------------------
 * settleCashCommission
 * ------------------------------------------------------------
 * Settles the outstanding platform commission on a single cash
 * payment. `actor` is always req.user (an admin/super_admin, already
 * verified by protect + authorize + requirePermission at the route
 * level) — this function performs the remaining, resource-specific
 * checks that can only happen once the Payment is loaded: business
 * state validation and admin city-scope enforcement (spec sections
 * 2, 4, 6, 9, 29).
 *
 * The settlement amount is ALWAYS payment.commissionAmount — nothing
 * from the request body is ever read for it (spec sections 4, 28).
 *
 * @param {string} paymentId
 * @param {import("mongoose").Document} actor - req.user (admin/super_admin)
 * @param {object} [options]
 * @param {string} [options.notes]
 * @param {string} [options.reference]
 * @returns {Promise<{ settlement: import("mongoose").Document, payment: import("mongoose").Document, alreadySettled: boolean }>}
 */
export async function settleCashCommission(paymentId, actor, options = {}) {
  const { notes = "", reference = "" } = options;

  if (!paymentId || !mongoose.isValidObjectId(paymentId)) {
    throw new SettlementError("Invalid paymentId", 400);
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) {
    throw new SettlementError("Payment not found", 404);
  }

  // ---- business rule: only cash + paid + due can ever be settled ----
  if (payment.paymentMethod !== "cash") {
    throw new SettlementError("Only cash payments require commission settlement", 400);
  }

  if (payment.paymentStatus !== "paid") {
    throw new SettlementError(
      `Payment must be 'paid' before its commission can be settled (currently '${payment.paymentStatus}')`,
      400
    );
  }

  // Idempotency (spec section 10) — a payment already settled is a
  // safe conflict, never a silent success and never a second write.
  if (payment.commissionStatus === "settled") {
    const existing = await CommissionSettlement.findOne({ payment: payment._id, status: "completed" });
    const error = new SettlementError("Commission for this payment has already been settled", 409);
    error.existingSettlement = existing;
    throw error;
  }

  if (payment.commissionStatus !== "due") {
    // Covers "not_applicable" (online payment / commission never
    // calculated) and "pending" (online payment's own commission state).
    throw new SettlementError(
      `Payment has no commission currently due for settlement (commissionStatus '${payment.commissionStatus}')`,
      400
    );
  }

  if (!payment.commissionAmount || payment.commissionAmount <= 0) {
    throw new SettlementError("Payment has no positive commission amount to settle", 422);
  }

  // ---- worker must still exist ----
  if (!payment.worker) {
    throw new SettlementError("Payment has no worker reference", 422);
  }

  const workerExists = await User.exists({ _id: payment.worker, role: "worker" });
  if (!workerExists) {
    throw new SettlementError("The worker on this payment no longer exists", 422);
  }

  // ---- admin city scope (super_admin bypasses inside canManageCity) ----
  const booking = await Booking.findById(payment.booking).select("city");
  if (!booking) {
    throw new SettlementError("The booking behind this payment no longer exists", 422);
  }

  if (actor.role === "admin" && !canManageCity(actor, booking.city)) {
    throw new SettlementError("This payment is outside your managed cities", 403);
  }

  // ---- atomic write: create settlement + flip Payment.commissionStatus ----
  let settlement;
  try {
    await withTransaction(async (session) => {
      const created = await CommissionSettlement.create(
        [
          {
            payment: payment._id,
            worker: payment.worker,
            amount: payment.commissionAmount,
            status: "completed",
            settledBy: actor._id,
            settledAt: new Date(),
            notes,
            reference,
          },
        ],
        { session: session || undefined }
      );
      settlement = created[0];

      payment.commissionStatus = "settled";
      await payment.save({ session: session || undefined });
    });
  } catch (error) {
    // Race condition: two concurrent settlement requests for the same
    // payment both pass the pre-check above, then both try to insert —
    // the partial unique index on CommissionSettlement.payment rejects
    // the loser with a duplicate-key error. Surface that as the same
    // safe 409 conflict rather than a 500 (spec section 10/11).
    if (error?.code === 11000) {
      const existing = await CommissionSettlement.findOne({ payment: payment._id, status: "completed" });
      const conflict = new SettlementError("Commission for this payment has already been settled", 409);
      conflict.existingSettlement = existing;
      throw conflict;
    }
    throw error;
  }

  return { settlement, payment };
}

/**
 * Clamps/normalizes page + limit — same convention as
 * services/earnings.service.js.
 */
function parsePagination({ page, limit }) {
  let parsedPage = parseInt(page, 10);
  let parsedLimit = parseInt(limit, 10);

  if (!Number.isInteger(parsedPage) || parsedPage < 1) parsedPage = DEFAULT_PAGE;
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1) parsedLimit = DEFAULT_LIMIT;
  if (parsedLimit > MAX_LIMIT) parsedLimit = MAX_LIMIT;

  return { page: parsedPage, limit: parsedLimit };
}

function parseFilterDate(value, { label, endOfDay = false }) {
  if (value === undefined || value === null || value === "") return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new SettlementError(`Invalid '${label}' date`, 400);
  }

  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

/**
 * ------------------------------------------------------------
 * getSettlementHistory
 * ------------------------------------------------------------
 * GET /settlements/commission — paginated, filterable settlement
 * history. Admins only ever see settlements for payments/bookings
 * inside their managedCities (spec section 14); super_admin sees
 * everything. Scoping is applied via an aggregation join against
 * Booking (through Payment) rather than fetched-then-filtered, so no
 * out-of-scope document is ever loaded into memory (spec section 30).
 */
export async function getSettlementHistory(actor, filters = {}) {
  const { page, limit } = parsePagination(filters);

  const match = {};

  if (filters.status) {
    if (!SETTLEMENT_STATUSES_VALUES.includes(filters.status)) {
      throw new SettlementError(`status must be one of: ${SETTLEMENT_STATUSES_VALUES.join(", ")}`, 400);
    }
    match.status = filters.status;
  }

  const from = parseFilterDate(filters.from, { label: "from" });
  const to = parseFilterDate(filters.to, { label: "to", endOfDay: true });

  if (from && to && from > to) {
    throw new SettlementError("'from' date must not be after 'to' date", 400);
  }

  if (from || to) {
    match.settledAt = {};
    if (from) match.settledAt.$gte = from;
    if (to) match.settledAt.$lte = to;
  }

  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: "payments",
        localField: "payment",
        foreignField: "_id",
        as: "paymentDoc",
      },
    },
    { $unwind: "$paymentDoc" },
    {
      $lookup: {
        from: "bookings",
        localField: "paymentDoc.booking",
        foreignField: "_id",
        as: "bookingDoc",
      },
    },
    { $unwind: { path: "$bookingDoc", preserveNullAndEmptyArrays: true } },
  ];

  // Admin scope enforced INSIDE the aggregation (never fetch-then-filter)
  // — mirrors utils/scope.js cityScopeFilter's intent, applied post-$lookup
  // since city lives on Booking, not on CommissionSettlement itself.
  if (actor.role === "admin") {
    const managedCities = actor.adminProfile?.managedCities || [];
    pipeline.push({ $match: { "bookingDoc.city": { $in: managedCities } } });
  }
  // super_admin: no additional restriction.

  pipeline.push({ $sort: { settledAt: -1, createdAt: -1 } });

  const countPipeline = [...pipeline, { $count: "total" }];
  const [countResult] = await CommissionSettlement.aggregate(countPipeline);
  const total = countResult?.total || 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  const dataPipeline = [
    ...pipeline,
    { $skip: (page - 1) * limit },
    { $limit: limit },
    {
      $project: {
        _id: 1,
        payment: 1,
        worker: 1,
        amount: 1,
        status: 1,
        settledBy: 1,
        settledAt: 1,
        notes: 1,
        reference: 1,
        createdAt: 1,
        updatedAt: 1,
        "paymentDoc._id": 1,
        "paymentDoc.amount": 1,
        "paymentDoc.paymentMethod": 1,
        "paymentDoc.paymentStatus": 1,
        "paymentDoc.commissionAmount": 1,
        "bookingDoc._id": 1,
        "bookingDoc.city": 1,
        "bookingDoc.category": 1,
      },
    },
  ];

  const rows = await CommissionSettlement.aggregate(dataPipeline);

  // Populate worker name / settledBy name in a single extra pass —
  // aggregation $lookup could do this too, but a targeted `populate`
  // via a second lightweight query keeps the pipeline above simpler
  // and this list is already page-limited (<=100 rows).
  const settlements = await CommissionSettlement.populate(rows, [
    { path: "worker", select: "name email" },
    { path: "settledBy", select: "name email role" },
  ]);

  const shaped = settlements.map((row) => ({
    id: row._id,
    paymentId: row.paymentDoc?._id || row.payment,
    workerId: row.worker?._id || row.worker,
    worker: row.worker?.name ? { name: row.worker.name, email: row.worker.email } : undefined,
    amount: row.amount,
    status: row.status,
    settledBy: row.settledBy?._id || row.settledBy,
    settledByName: row.settledBy?.name,
    settledAt: row.settledAt,
    notes: row.notes,
    reference: row.reference,
    payment: row.paymentDoc
      ? {
          amount: row.paymentDoc.amount,
          paymentMethod: row.paymentDoc.paymentMethod,
          paymentStatus: row.paymentDoc.paymentStatus,
          commissionAmount: row.paymentDoc.commissionAmount,
        }
      : undefined,
    booking: row.bookingDoc ? { city: row.bookingDoc.city, category: row.bookingDoc.category } : undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  return { settlements: shaped, pagination: { page, limit, total, totalPages } };
}

/**
 * ------------------------------------------------------------
 * getDueCommissions
 * ------------------------------------------------------------
 * GET /settlements/commission/due — the list an admin actually needs
 * to act on: cash + paid + commissionStatus="due" payments, scoped to
 * their managedCities (super_admin sees all). This is intentionally
 * narrow (spec section 23/24 — "minimal settlement section", NOT the
 * Phase 5B-4 financial reports/analytics dashboard): it exists only
 * to drive the "Settle Commission" action list, with no aggregated
 * totals, charts, or date-range revenue analytics.
 */
export async function getDueCommissions(actor, filters = {}) {
  const { page, limit } = parsePagination(filters);

  const match = {
    paymentMethod: "cash",
    paymentStatus: "paid",
    commissionStatus: "due",
  };

  const pipeline = [
    { $match: match },
    {
      $lookup: {
        from: "bookings",
        localField: "booking",
        foreignField: "_id",
        as: "bookingDoc",
      },
    },
    { $unwind: { path: "$bookingDoc", preserveNullAndEmptyArrays: true } },
  ];

  if (actor.role === "admin") {
    const managedCities = actor.adminProfile?.managedCities || [];
    pipeline.push({ $match: { "bookingDoc.city": { $in: managedCities } } });
  }

  pipeline.push({ $sort: { paidAt: -1, createdAt: -1 } });

  const countPipeline = [...pipeline, { $count: "total" }];
  const [countResult] = await Payment.aggregate(countPipeline);
  const total = countResult?.total || 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  const dataPipeline = [
    ...pipeline,
    { $skip: (page - 1) * limit },
    { $limit: limit },
    {
      $project: {
        _id: 1,
        worker: 1,
        amount: 1,
        commissionRate: 1,
        commissionAmount: 1,
        workerAmount: 1,
        paymentMethod: 1,
        paymentStatus: 1,
        commissionStatus: 1,
        paidAt: 1,
        "bookingDoc._id": 1,
        "bookingDoc.city": 1,
        "bookingDoc.category": 1,
      },
    },
  ];

  const rows = await Payment.aggregate(dataPipeline);
  const populated = await Payment.populate(rows, [{ path: "worker", select: "name email" }]);

  const payments = populated.map((row) => ({
    paymentId: row._id,
    workerId: row.worker?._id || row.worker,
    worker: row.worker?.name ? { name: row.worker.name, email: row.worker.email } : undefined,
    amount: row.amount,
    commissionRate: row.commissionRate,
    commissionAmount: row.commissionAmount,
    workerAmount: row.workerAmount,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    commissionStatus: row.commissionStatus,
    paidAt: row.paidAt,
    booking: row.bookingDoc ? { city: row.bookingDoc.city, category: row.bookingDoc.category } : undefined,
  }));

  return { payments, pagination: { page, limit, total, totalPages } };
}

export default { settleCashCommission, getSettlementHistory, getDueCommissions, SettlementError };
