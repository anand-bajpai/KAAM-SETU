import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import User from "../models/User.js";
import WorkerPayout, { PAYOUT_STATUSES_VALUES } from "../models/WorkerPayout.js";
import { roundMoney } from "../utils/money.js";
import { toCsv } from "../utils/csv.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * PAYOUT SERVICE — worker earnings -> payable balance -> payout
 * ============================================================
 *
 *   completed booking + paid ONLINE payment
 *     -> Payment.workerAmount (gross - commission, fixed by commission.service)
 *     -> available balance (payout === null)
 *     -> WorkerPayout(pending)   payments atomically claimed via Payment.payout
 *     -> WorkerPayout(completed) admin records the transfer reference
 *
 * Safety properties:
 *  - Double payout: a payment can only be claimed while `payout` is null; the
 *    claim is a single atomic updateMany whose modifiedCount is verified.
 *  - Negative balance: adjustment must be <= workerAmount, so net >= 0.
 *  - Amounts are ALWAYS recomputed server-side from Payment documents.
 *  - Duplicate transfer reference is blocked by a partial unique index.
 * ============================================================
 */

export class PayoutError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "PayoutError";
    this.statusCode = statusCode;
  }
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
export const EXPORT_MAX_ROWS = 5000;

const toId = (value) => new mongoose.Types.ObjectId(value);

function parsePagination({ page, limit }) {
  let p = parseInt(page, 10);
  let l = parseInt(limit, 10);
  if (!Number.isInteger(p) || p < 1) p = 1;
  if (!Number.isInteger(l) || l < 1) l = DEFAULT_LIMIT;
  if (l > MAX_LIMIT) l = MAX_LIMIT;
  return { page: p, limit: l };
}

function parseDate(value, label, endOfDay = false) {
  if (value === undefined || value === null || value === "") return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new PayoutError(`Invalid '${label}' date`, 400);
  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

/**
 * Pure: totals + net for a set of payments and an admin adjustment.
 * Throws PayoutError if the adjustment would make the payout negative.
 */
export function computePayoutAmounts(payments, adjustmentAmount = 0) {
  const adjustment = roundMoney(adjustmentAmount);
  if (!Number.isFinite(Number(adjustmentAmount)) || adjustment < 0) {
    throw new PayoutError("adjustmentAmount must be a non-negative number", 400);
  }
  let gross = 0;
  let commission = 0;
  let worker = 0;
  for (const p of payments) {
    gross += p.amount || 0;
    commission += p.commissionAmount || 0;
    worker += p.workerAmount || 0;
  }
  gross = roundMoney(gross);
  commission = roundMoney(commission);
  worker = roundMoney(worker);
  if (adjustment > worker) {
    throw new PayoutError("adjustmentAmount cannot exceed the worker's earnings (net would be negative)", 400);
  }
  return {
    grossAmount: gross,
    commissionAmount: commission,
    workerAmount: worker,
    adjustmentAmount: adjustment,
    netAmount: roundMoney(worker - adjustment),
  };
}

function adminCities(actor) {
  return actor?.adminProfile?.managedCities || [];
}

/** Mongo filter limiting WorkerPayout docs to an admin's managed cities. */
function payoutScopeFilter(actor) {
  if (!actor || actor.role === "super_admin") return {};
  const managed = adminCities(actor);
  return {
    "cities.0": { $exists: true },
    cities: { $not: { $elemMatch: { $nin: managed } } },
  };
}

function canManagePayout(actor, payout) {
  if (actor.role === "super_admin") return true;
  const managed = adminCities(actor);
  const cities = payout.cities || [];
  return cities.length > 0 && cities.every((c) => managed.includes(c));
}

/** Aggregation stages selecting payments that can be paid out right now. */
function eligibleStages(actor, { workerId, paymentIds } = {}) {
  const match = {
    paymentMethod: "online",
    paymentStatus: "paid",
    payout: null,
    workerAmount: { $gt: 0 },
  };
  if (workerId) match.worker = toId(workerId);
  if (paymentIds) match._id = { $in: paymentIds.map(toId) };

  const stages = [
    { $match: match },
    {
      $lookup: {
        from: "bookings",
        localField: "booking",
        foreignField: "_id",
        as: "bookingDoc",
        pipeline: [{ $project: { status: 1, city: 1 } }],
      },
    },
    { $unwind: "$bookingDoc" },
    { $match: { "bookingDoc.status": "completed" } },
  ];
  if (actor && actor.role === "admin") {
    stages.push({ $match: { "bookingDoc.city": { $in: adminCities(actor) } } });
  }
  return stages;
}

/** Worker's own balance summary (never scoped by anything but worker id). */
export async function getWorkerBalance(workerId) {
  const groups = await Payment.aggregate([
    { $match: { worker: toId(workerId), paymentStatus: "paid" } },
    {
      $lookup: {
        from: "bookings",
        localField: "booking",
        foreignField: "_id",
        as: "b",
        pipeline: [{ $project: { status: 1 } }],
      },
    },
    {
      $group: {
        _id: {
          method: "$paymentMethod",
          claimed: { $ne: [{ $ifNull: ["$payout", null] }, null] },
          completed: { $eq: [{ $arrayElemAt: ["$b.status", 0] }, "completed"] },
          commissionStatus: "$commissionStatus",
        },
        gross: { $sum: "$amount" },
        commission: { $sum: "$commissionAmount" },
        worker: { $sum: "$workerAmount" },
        count: { $sum: 1 },
      },
    },
  ]);

  const payoutTotals = await WorkerPayout.aggregate([
    { $match: { worker: toId(workerId) } },
    { $group: { _id: "$status", net: { $sum: "$netAmount" }, adjustments: { $sum: "$adjustmentAmount" }, count: { $sum: 1 } } },
  ]);
  const byStatus = Object.fromEntries(payoutTotals.map((t) => [t._id, t]));

  let totalEarnings = 0;
  let commissionDeducted = 0;
  let available = 0;
  let awaitingCompletion = 0;
  let cashEarnings = 0;
  let cashCommissionDue = 0;

  for (const g of groups) {
    const { method, claimed, completed, commissionStatus } = g._id;
    totalEarnings += g.worker;
    commissionDeducted += g.commission;
    if (method === "cash") {
      cashEarnings += g.worker;
      if (commissionStatus === "due") cashCommissionDue += g.commission;
    } else if (!claimed) {
      if (completed) available += g.worker;
      else awaitingCompletion += g.worker;
    }
  }

  const pendingPayouts = byStatus.pending?.net || 0;
  return {
    totalEarnings: roundMoney(totalEarnings),
    commissionDeducted: roundMoney(commissionDeducted),
    availableBalance: roundMoney(available),
    pendingBalance: roundMoney(awaitingCompletion + pendingPayouts),
    pendingPayouts: roundMoney(pendingPayouts),
    awaitingJobCompletion: roundMoney(awaitingCompletion),
    settledAmount: roundMoney(byStatus.completed?.net || 0),
    adjustmentsDeducted: roundMoney(byStatus.completed?.adjustments || 0),
    cashEarnings: roundMoney(cashEarnings),
    cashCommissionDue: roundMoney(cashCommissionDue),
    currency: "INR",
  };
}

export async function getWorkerPayoutHistory(workerId, filters = {}) {
  return listPayouts(null, { ...filters, worker: workerId }, { ownerOnly: true });
}

/** Admin: per-worker payable balances (eligible, unclaimed online earnings). */
export async function listWorkerBalances(actor, filters = {}) {
  const { page, limit } = parsePagination(filters);
  const pipeline = [
    ...eligibleStages(actor),
    {
      $group: {
        _id: "$worker",
        availableAmount: { $sum: "$workerAmount" },
        grossAmount: { $sum: "$amount" },
        commissionAmount: { $sum: "$commissionAmount" },
        paymentCount: { $sum: 1 },
        oldestPaidAt: { $min: "$paidAt" },
      },
    },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "u", pipeline: [{ $project: { name: 1, email: 1, phone: 1 } }] } },
    { $unwind: "$u" },
    { $sort: { availableAmount: -1, _id: 1 } },
    {
      $facet: {
        rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: "n" }],
      },
    },
  ];
  const [result] = await Payment.aggregate(pipeline);
  const total = result?.total?.[0]?.n || 0;
  const balances = (result?.rows || []).map((r) => ({
    workerId: r._id,
    name: r.u.name,
    email: r.u.email,
    phone: r.u.phone,
    availableAmount: roundMoney(r.availableAmount),
    grossAmount: roundMoney(r.grossAmount),
    commissionAmount: roundMoney(r.commissionAmount),
    paymentCount: r.paymentCount,
    oldestPaidAt: r.oldestPaidAt,
  }));
  return { balances, pagination: { page, limit, total, totalPages: total ? Math.ceil(total / limit) : 0 } };
}

async function releaseClaims(payoutId) {
  await Payment.updateMany({ payout: payoutId }, { $set: { payout: null } });
}

/**
 * Create a pending payout for a worker's eligible online earnings.
 * Amounts are never read from the client.
 */
export async function createPayout(actor, input = {}) {
  const { workerId, paymentIds, adjustmentAmount = 0, adjustmentReason = "", notes = "" } = input;

  if (!workerId || !mongoose.isValidObjectId(workerId)) throw new PayoutError("Invalid workerId", 400);
  if (paymentIds !== undefined) {
    if (!Array.isArray(paymentIds) || paymentIds.length === 0 || paymentIds.length > 500 || !paymentIds.every((id) => mongoose.isValidObjectId(id))) {
      throw new PayoutError("paymentIds must be a non-empty array (max 500) of valid ids", 400);
    }
  }
  const adjustment = Number(adjustmentAmount);
  if (!Number.isFinite(adjustment) || adjustment < 0) throw new PayoutError("adjustmentAmount must be a non-negative number", 400);
  if (adjustment > 0 && !String(adjustmentReason).trim()) throw new PayoutError("adjustmentReason is required when an adjustment is applied", 400);

  const worker = await User.exists({ _id: workerId, role: "worker" });
  if (!worker) throw new PayoutError("Worker not found", 404);

  const uniqueIds = paymentIds ? [...new Set(paymentIds.map(String))] : undefined;
  const candidates = await Payment.aggregate([...eligibleStages(actor, { workerId, paymentIds: uniqueIds }), { $project: { _id: 1 } }]);
  const ids = candidates.map((c) => c._id);

  if (ids.length === 0) throw new PayoutError("No eligible earnings to pay out for this worker", 409);
  if (uniqueIds && ids.length !== uniqueIds.length) {
    throw new PayoutError("Some payments are not eligible (must be paid online, booking completed, unclaimed and in your scope)", 409);
  }

  const payoutId = new mongoose.Types.ObjectId();

  // Atomic claim: only payments whose `payout` is still null are taken.
  const claim = await Payment.updateMany(
    { _id: { $in: ids }, worker: toId(workerId), payout: null, paymentStatus: "paid", paymentMethod: "online" },
    { $set: { payout: payoutId } }
  );
  if (claim.modifiedCount !== ids.length) {
    await releaseClaims(payoutId);
    throw new PayoutError("Earnings changed while creating the payout (possible concurrent payout). Please retry.", 409);
  }

  try {
    const claimed = await Payment.aggregate([
      { $match: { payout: payoutId } },
      { $lookup: { from: "bookings", localField: "booking", foreignField: "_id", as: "b", pipeline: [{ $project: { city: 1 } }] } },
      { $project: { amount: 1, commissionAmount: 1, workerAmount: 1, city: { $arrayElemAt: ["$b.city", 0] } } },
    ]);
    const amounts = computePayoutAmounts(claimed, adjustment);
    if (amounts.netAmount <= 0) throw new PayoutError("Payout net amount must be greater than zero", 400);

    const payout = await WorkerPayout.create({
      _id: payoutId,
      worker: workerId,
      payments: claimed.map((c) => c._id),
      paymentCount: claimed.length,
      cities: [...new Set(claimed.map((c) => c.city).filter(Boolean))],
      ...amounts,
      adjustmentReason: String(adjustmentReason).trim().slice(0, 300),
      notes: String(notes).trim().slice(0, 500),
      status: "pending",
      createdBy: actor._id,
    });
    return payout;
  } catch (error) {
    await releaseClaims(payoutId).catch((e) => logger.error("Failed to release payout claims", { payoutId: String(payoutId), error: e.message }));
    throw error;
  }
}

async function loadScopedPayout(actor, payoutId) {
  if (!payoutId || !mongoose.isValidObjectId(payoutId)) throw new PayoutError("Invalid payoutId", 400);
  const payout = await WorkerPayout.findById(payoutId);
  if (!payout) throw new PayoutError("Payout not found", 404);
  if (!canManagePayout(actor, payout)) throw new PayoutError("This payout is outside your managed cities", 403);
  return payout;
}

/** Record that the transfer was made. Requires an external reference. */
export async function completePayout(actor, payoutId, { reference, notes } = {}) {
  const ref = typeof reference === "string" ? reference.trim() : "";
  if (ref.length < 3 || ref.length > 200) throw new PayoutError("reference (transfer/UTR id, 3-200 chars) is required", 400);

  const existing = await loadScopedPayout(actor, payoutId);
  if (existing.status !== "pending") throw new PayoutError(`Payout is already ${existing.status}`, 409);

  const set = { status: "completed", completedBy: actor._id, completedAt: new Date(), reference: ref };
  if (typeof notes === "string" && notes.trim()) set.notes = notes.trim().slice(0, 500);

  try {
    const updated = await WorkerPayout.findOneAndUpdate({ _id: existing._id, status: "pending" }, { $set: set }, { returnDocument: "after" });
    if (!updated) throw new PayoutError("Payout is no longer pending", 409);
    return updated;
  } catch (error) {
    if (error?.code === 11000) throw new PayoutError("This transfer reference has already been recorded on another payout", 409);
    throw error;
  }
}

/** Cancel a pending payout and release its payments back to the balance. */
export async function cancelPayout(actor, payoutId, { reason } = {}) {
  const existing = await loadScopedPayout(actor, payoutId);

  if (existing.status === "completed") throw new PayoutError("A completed payout cannot be cancelled", 409);
  if (existing.status === "cancelled") {
    await releaseClaims(existing._id); // idempotent repair path
    return { payout: existing, alreadyCancelled: true };
  }

  const updated = await WorkerPayout.findOneAndUpdate(
    { _id: existing._id, status: "pending" },
    { $set: { status: "cancelled", cancelledBy: actor._id, cancelledAt: new Date(), cancelReason: String(reason || "").trim().slice(0, 300) } },
    { returnDocument: "after" }
  );
  if (!updated) throw new PayoutError("Payout is no longer pending", 409);
  await releaseClaims(updated._id);
  return { payout: updated, alreadyCancelled: false };
}

function buildPayoutFilter(actor, filters, ownerOnly) {
  const match = ownerOnly ? {} : payoutScopeFilter(actor);
  if (filters.worker) {
    if (!mongoose.isValidObjectId(filters.worker)) throw new PayoutError("Invalid worker id", 400);
    match.worker = toId(filters.worker);
  }
  if (filters.status) {
    if (!PAYOUT_STATUSES_VALUES.includes(filters.status)) throw new PayoutError(`status must be one of: ${PAYOUT_STATUSES_VALUES.join(", ")}`, 400);
    match.status = filters.status;
  }
  const from = parseDate(filters.from, "from");
  const to = parseDate(filters.to, "to", true);
  if (from && to && from > to) throw new PayoutError("'from' date must not be after 'to' date", 400);
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = from;
    if (to) match.createdAt.$lte = to;
  }
  return match;
}

export function shapePayout(p) {
  return {
    id: p._id,
    workerId: p.worker?._id || p.worker,
    worker: p.worker?.name ? { id: p.worker._id, name: p.worker.name, email: p.worker.email, phone: p.worker.phone } : undefined,
    paymentCount: p.paymentCount,
    grossAmount: p.grossAmount,
    commissionAmount: p.commissionAmount,
    workerAmount: p.workerAmount,
    adjustmentAmount: p.adjustmentAmount,
    adjustmentReason: p.adjustmentReason,
    netAmount: p.netAmount,
    currency: p.currency,
    status: p.status,
    reference: p.reference,
    notes: p.notes,
    createdAt: p.createdAt,
    completedAt: p.completedAt,
    cancelledAt: p.cancelledAt,
    cancelReason: p.cancelReason,
  };
}

export async function listPayouts(actor, filters = {}, { ownerOnly = false } = {}) {
  const { page, limit } = parsePagination(filters);
  const match = buildPayoutFilter(actor, filters, ownerOnly);
  const [total, rows] = await Promise.all([
    WorkerPayout.countDocuments(match),
    WorkerPayout.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("worker", "name email phone")
      .lean(),
  ]);
  return { payouts: rows.map(shapePayout), pagination: { page, limit, total, totalPages: total ? Math.ceil(total / limit) : 0 } };
}

export async function getPayout(actor, payoutId) {
  const payout = await loadScopedPayout(actor, payoutId);
  await payout.populate("worker", "name email phone");
  return shapePayout(payout.toObject());
}

export async function exportPayoutsCsv(actor, filters = {}) {
  const match = buildPayoutFilter(actor, filters, false);
  const rows = await WorkerPayout.find(match).sort({ createdAt: -1 }).limit(EXPORT_MAX_ROWS).populate("worker", "name email").lean();
  return toCsv(
    [
      { label: "Payout ID", value: (r) => String(r._id) },
      { label: "Worker", value: (r) => r.worker?.name },
      { label: "Worker Email", value: (r) => r.worker?.email },
      { label: "Status", value: (r) => r.status },
      { label: "Payments", value: (r) => r.paymentCount },
      { label: "Gross", value: (r) => r.grossAmount },
      { label: "Commission", value: (r) => r.commissionAmount },
      { label: "Worker Share", value: (r) => r.workerAmount },
      { label: "Adjustment", value: (r) => r.adjustmentAmount },
      { label: "Net Paid", value: (r) => r.netAmount },
      { label: "Reference", value: (r) => r.reference },
      { label: "Created At", value: (r) => r.createdAt },
      { label: "Completed At", value: (r) => r.completedAt },
    ],
    rows
  );
}

export default {
  getWorkerBalance,
  getWorkerPayoutHistory,
  listWorkerBalances,
  createPayout,
  completePayout,
  cancelPayout,
  listPayouts,
  getPayout,
  exportPayoutsCsv,
  computePayoutAmounts,
  shapePayout,
  PayoutError,
};
