import Payment from "../models/Payment.js";
import User from "../models/User.js";
import { cityScopeFilter } from "../utils/scope.js";

/**
 * ============================================================
 * FINANCIAL REPORT SERVICE — PHASE 5B-4
 * ============================================================
 *
 * Every number in this file is computed via MongoDB aggregation
 * directly against the EXISTING Payment collection (source of truth
 * since Phase 5A/5B-1) and, for the Super Admin platform summary, the
 * existing User collection — no new financial/ledger model, no
 * find-all-then-loop-in-Node.js, no counters duplicated into another
 * collection (spec sections 4, 6, 26, 27, 37).
 *
 * READ ONLY: nothing in this file ever calls .save()/.updateOne()/
 * .create() — every exported function only ever aggregates and
 * returns (spec sections 25/26).
 *
 * Commission due/settled/outstanding are read directly off
 * Payment.commissionStatus (the same field services/commission.service.js
 * and services/settlement.service.js already treat as the single
 * source of truth) rather than re-derived from CommissionSettlement —
 * settlement.service.js always flips commissionStatus to "settled" in
 * the same atomic write that creates the settlement record, so the two
 * can never disagree, and reading Payment directly avoids an extra
 * join for every report (spec section 25 — reports stay compatible
 * with, without needing to re-query, Phase 5B-3 settlement data).
 * ============================================================
 */

export class FinancialReportError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "FinancialReportError";
    this.statusCode = statusCode;
  }
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const DEFAULT_TREND_DAYS = 30; // spec section 13 — sensible default window when no from/to given

const GROUP_BY_FORMATS = {
  daily: "%Y-%m-%d",
  weekly: "%G-W%V", // ISO week
  monthly: "%Y-%m",
};

/**
 * ------------------------------------------------------------
 * shared helpers
 * ------------------------------------------------------------
 */

function parseFilterDate(value, { label, endOfDay = false }) {
  if (value === undefined || value === null || value === "") return undefined;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new FinancialReportError(`Invalid '${label}' date`, 400);
  }

  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

function parseDateRange(filters) {
  const from = parseFilterDate(filters.from, { label: "from" });
  const to = parseFilterDate(filters.to, { label: "to", endOfDay: true });

  if (from && to && from > to) {
    throw new FinancialReportError("'from' date must not be after 'to' date", 400);
  }

  return { from, to };
}

function parsePagination({ page, limit }) {
  let parsedPage = parseInt(page, 10);
  let parsedLimit = parseInt(limit, 10);

  if (!Number.isInteger(parsedPage) || parsedPage < 1) parsedPage = DEFAULT_PAGE;
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1) parsedLimit = DEFAULT_LIMIT;
  if (parsedLimit > MAX_LIMIT) parsedLimit = MAX_LIMIT;

  return { page: parsedPage, limit: parsedLimit };
}

/**
 * Every report needs booking.city/category, but that lives on Booking,
 * not Payment — so every pipeline joins it in exactly this one way
 * (spec section 15 — "inspect existing Booking schema before deciding
 * which city field is authoritative": Booking.city is that field,
 * already used everywhere else in the codebase for scope checks, e.g.
 * payment.controller.js's getPaymentById/getPaymentsForBooking).
 */
function bookingLookupStages() {
  return [
    { $lookup: { from: "bookings", localField: "booking", foreignField: "_id", as: "bookingDoc" } },
    { $unwind: { path: "$bookingDoc", preserveNullAndEmptyArrays: true } },
  ];
}

/**
 * Admin city scope (spec sections 2, 11, 33) — reuses the EXISTING
 * centralized helper (utils/scope.js) rather than duplicating the
 * managedCities logic here. super_admin gets an empty filter (global
 * access); an admin with no managedCities yet gets a filter that
 * matches nothing, same fail-closed behavior as everywhere else this
 * helper is already used (payment.controller.js, worker.controller.js).
 * Must run AFTER bookingLookupStages() since it filters on the joined
 * "bookingDoc.city" field.
 */
function scopeMatchStage(actor) {
  const filter = cityScopeFilter(actor, "bookingDoc.city");
  return Object.keys(filter).length ? [{ $match: filter }] : [];
}

/**
 * Validates an admin-supplied `city` filter is actually inside their
 * own managedCities — an admin can narrow their own scope further via
 * a query param, but can never use it to broaden it (spec section 11).
 */
function assertCityInScope(actor, city) {
  if (!city || actor.role === "super_admin") return;
  const managedCities = actor.adminProfile?.managedCities || [];
  if (!managedCities.includes(city)) {
    throw new FinancialReportError("This city is outside your managed cities", 403);
  }
}

const SUM_REVENUE_GROUP_FIELDS = {
  revenue: { $sum: "$amount" },
  commission: { $sum: "$commissionAmount" },
  workerEarnings: { $sum: "$workerAmount" },
  paidJobs: { $sum: 1 },
};

/**
 * ------------------------------------------------------------
 * getFinancialOverview
 * ------------------------------------------------------------
 * GET /admin/financial/overview
 *
 * Returns THREE clearly separated sections (spec section 13):
 *   - lifetime  : all-time totals, NEVER affected by from/to
 *   - current   : commission due/settled/outstanding — always the
 *                 CURRENT state, not a historical snapshot, since
 *                 "commission due" describes money owed right now
 *   - filtered  : only present when from/to were supplied; the exact
 *                 same KPI shape as `lifetime` but restricted to that
 *                 date window. Never silently replaces `lifetime`.
 *
 * Additionally includes a `platform` section (Total Users/Workers/
 * Active Workers/Admins) for super_admin only (spec section 4).
 */
export async function getFinancialOverview(actor, filters = {}) {
  const { from, to } = parseDateRange(filters);

  const scopeStages = [...bookingLookupStages(), ...scopeMatchStage(actor)];

  const [lifetimeResult] = await Payment.aggregate([
    { $match: { paymentStatus: "paid" } },
    ...scopeStages,
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: "$amount" },
        platformCommission: { $sum: "$commissionAmount" },
        workerEarnings: { $sum: "$workerAmount" },
        paidJobs: { $sum: 1 },
        cashRevenue: { $sum: { $cond: [{ $eq: ["$paymentMethod", "cash"] }, "$amount", 0] } },
        onlineRevenue: { $sum: { $cond: [{ $eq: ["$paymentMethod", "online"] }, "$amount", 0] } },
      },
    },
  ]);

  const lifetime = {
    totalRevenue: lifetimeResult?.totalRevenue || 0,
    platformCommission: lifetimeResult?.platformCommission || 0,
    workerEarnings: lifetimeResult?.workerEarnings || 0,
    paidJobs: lifetimeResult?.paidJobs || 0,
    cashRevenue: lifetimeResult?.cashRevenue || 0,
    onlineRevenue: lifetimeResult?.onlineRevenue || 0,
  };

  // ---- current commission state (spec section 5) ----
  const commissionRows = await Payment.aggregate([
    { $match: { commissionStatus: { $in: ["due", "settled"] } } },
    ...scopeStages,
    { $group: { _id: "$commissionStatus", amount: { $sum: "$commissionAmount" } } },
  ]);

  const commissionByStatus = { due: 0, settled: 0 };
  for (const row of commissionRows) {
    commissionByStatus[row._id] = row.amount;
  }

  const current = {
    commissionDue: commissionByStatus.due,
    commissionSettled: commissionByStatus.settled,
    // Outstanding commission IS commission due — no separate/arbitrary
    // calculation (spec section 5's explicit definition).
    outstandingCommission: commissionByStatus.due,
  };

  // ---- optional date-filtered KPI block ----
  let filtered = null;
  if (from || to) {
    const paidAtMatch = {};
    if (from) paidAtMatch.$gte = from;
    if (to) paidAtMatch.$lte = to;

    const [filteredResult] = await Payment.aggregate([
      { $match: { paymentStatus: "paid", paidAt: paidAtMatch } },
      ...scopeStages,
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
          platformCommission: { $sum: "$commissionAmount" },
          workerEarnings: { $sum: "$workerAmount" },
          paidJobs: { $sum: 1 },
          cashRevenue: { $sum: { $cond: [{ $eq: ["$paymentMethod", "cash"] }, "$amount", 0] } },
          onlineRevenue: { $sum: { $cond: [{ $eq: ["$paymentMethod", "online"] }, "$amount", 0] } },
        },
      },
    ]);

    filtered = {
      from: from || null,
      to: to || null,
      totalRevenue: filteredResult?.totalRevenue || 0,
      platformCommission: filteredResult?.platformCommission || 0,
      workerEarnings: filteredResult?.workerEarnings || 0,
      paidJobs: filteredResult?.paidJobs || 0,
      cashRevenue: filteredResult?.cashRevenue || 0,
      onlineRevenue: filteredResult?.onlineRevenue || 0,
    };
  }

  const result = {
    scope: actor.role === "super_admin" ? "global" : "city",
    managedCities: actor.role === "admin" ? actor.adminProfile?.managedCities || [] : undefined,
    lifetime,
    current,
    filtered,
  };

  if (actor.role === "super_admin") {
    result.platform = await getPlatformUserSummary();
  }

  return result;
}

/**
 * ------------------------------------------------------------
 * getPlatformUserSummary
 * ------------------------------------------------------------
 * Super-admin-only platform counters (spec section 4) — computed
 * directly from the existing User collection via aggregation, no
 * separate counters collection.
 */
export async function getPlatformUserSummary() {
  const [workerRow] = await User.aggregate([
    { $match: { role: "worker" } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        active: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$workerProfile.verificationStatus", "approved"] },
                  { $eq: ["$workerProfile.isAvailable", true] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  const [totalUsers, totalAdmins] = await Promise.all([
    User.countDocuments({ role: "user" }),
    User.countDocuments({ role: "admin" }),
  ]);

  return {
    totalUsers,
    totalWorkers: workerRow?.total || 0,
    activeWorkers: workerRow?.active || 0,
    totalAdmins,
  };
}

/**
 * ------------------------------------------------------------
 * getRevenueTrend
 * ------------------------------------------------------------
 * GET /admin/financial/revenue-trend
 * Query: groupBy (daily|weekly|monthly, default daily), from, to
 * (defaults to the last 30 days when omitted — spec section 13).
 */
export async function getRevenueTrend(actor, filters = {}) {
  const groupBy = filters.groupBy || "daily";
  if (!GROUP_BY_FORMATS[groupBy]) {
    throw new FinancialReportError(`groupBy must be one of: ${Object.keys(GROUP_BY_FORMATS).join(", ")}`, 400);
  }

  let { from, to } = parseDateRange(filters);
  if (!from && !to) {
    to = new Date();
    from = new Date(to);
    from.setUTCDate(from.getUTCDate() - DEFAULT_TREND_DAYS);
  } else {
    if (!to) to = new Date();
    if (!from) {
      from = new Date(to);
      from.setUTCDate(from.getUTCDate() - DEFAULT_TREND_DAYS);
    }
  }

  const rows = await Payment.aggregate([
    { $match: { paymentStatus: "paid", paidAt: { $gte: from, $lte: to } } },
    ...bookingLookupStages(),
    ...scopeMatchStage(actor),
    {
      $group: {
        _id: { $dateToString: { format: GROUP_BY_FORMATS[groupBy], date: "$paidAt" } },
        revenue: { $sum: "$amount" },
        commission: { $sum: "$commissionAmount" },
        workerEarnings: { $sum: "$workerAmount" },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: "$_id", revenue: 1, commission: 1, workerEarnings: 1 } },
  ]);

  return { groupBy, from, to, trend: rows };
}

/**
 * ------------------------------------------------------------
 * getRevenueByCity
 * ------------------------------------------------------------
 * GET /admin/financial/by-city
 */
export async function getRevenueByCity(actor, filters = {}) {
  const { from, to } = parseDateRange(filters);

  const match = { paymentStatus: "paid" };
  if (from || to) {
    match.paidAt = {};
    if (from) match.paidAt.$gte = from;
    if (to) match.paidAt.$lte = to;
  }

  const rows = await Payment.aggregate([
    { $match: match },
    ...bookingLookupStages(),
    { $match: { "bookingDoc.city": { $exists: true, $ne: null } } },
    ...scopeMatchStage(actor),
    {
      $group: {
        _id: "$bookingDoc.city",
        ...SUM_REVENUE_GROUP_FIELDS,
      },
    },
    { $sort: { revenue: -1 } },
    { $project: { _id: 0, city: "$_id", revenue: 1, commission: 1, workerEarnings: 1, paidJobs: 1 } },
  ]);

  return rows;
}

/**
 * ------------------------------------------------------------
 * getRevenueByCategory
 * ------------------------------------------------------------
 * GET /admin/financial/by-category
 */
export async function getRevenueByCategory(actor, filters = {}) {
  const { from, to } = parseDateRange(filters);

  const match = { paymentStatus: "paid" };
  if (from || to) {
    match.paidAt = {};
    if (from) match.paidAt.$gte = from;
    if (to) match.paidAt.$lte = to;
  }

  const rows = await Payment.aggregate([
    { $match: match },
    ...bookingLookupStages(),
    { $match: { "bookingDoc.category": { $exists: true, $ne: null } } },
    ...scopeMatchStage(actor),
    {
      $group: {
        _id: "$bookingDoc.category",
        ...SUM_REVENUE_GROUP_FIELDS,
      },
    },
    { $sort: { revenue: -1 } },
    { $project: { _id: 0, category: "$_id", revenue: 1, commission: 1, workerEarnings: 1, paidJobs: 1 } },
  ]);

  return rows;
}

/**
 * ------------------------------------------------------------
 * getWorkerFinancialSummary
 * ------------------------------------------------------------
 * GET /admin/financial/workers — paginated worker-level financial
 * summary (spec section 17). `city`/`category` further narrow within
 * the admin's own scope (validated via assertCityInScope); `search`
 * matches worker name, applied AFTER grouping so it filters on the
 * joined worker profile, not raw payment rows.
 */
export async function getWorkerFinancialSummary(actor, filters = {}) {
  const { page, limit } = parsePagination(filters);
  assertCityInScope(actor, filters.city);

  const match = { paymentStatus: "paid" };

  const pipeline = [
    { $match: match },
    ...bookingLookupStages(),
    ...scopeMatchStage(actor),
  ];

  if (filters.city) {
    pipeline.push({ $match: { "bookingDoc.city": filters.city } });
  }
  if (filters.category) {
    pipeline.push({ $match: { "bookingDoc.category": filters.category } });
  }

  pipeline.push({
    $group: {
      _id: "$worker",
      totalJobs: { $sum: 1 },
      totalRevenue: { $sum: "$amount" },
      totalCommission: { $sum: "$commissionAmount" },
      workerEarnings: { $sum: "$workerAmount" },
      commissionDue: { $sum: { $cond: [{ $eq: ["$commissionStatus", "due"] }, "$commissionAmount", 0] } },
      commissionSettled: { $sum: { $cond: [{ $eq: ["$commissionStatus", "settled"] }, "$commissionAmount", 0] } },
    },
  });

  pipeline.push(
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "workerDoc" } },
    { $unwind: "$workerDoc" }
  );

  if (filters.search) {
    // Never trust the raw string as a regex special-char-free value —
    // escape it so a search term like "a.b" can't be misread as regex.
    const escaped = String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    pipeline.push({ $match: { "workerDoc.name": { $regex: escaped, $options: "i" } } });
  }

  pipeline.push({ $sort: { totalRevenue: -1 } });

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
        _id: 0,
        workerId: "$_id",
        workerName: "$workerDoc.name",
        totalJobs: 1,
        totalRevenue: 1,
        totalCommission: 1,
        workerEarnings: 1,
        commissionDue: 1,
        commissionSettled: 1,
      },
    },
  ];

  const workers = await Payment.aggregate(dataPipeline);

  return { workers, pagination: { page, limit, total, totalPages } };
}

/**
 * ------------------------------------------------------------
 * getPaymentMethodSummary
 * ------------------------------------------------------------
 * GET /admin/financial/payment-methods
 */
export async function getPaymentMethodSummary(actor, filters = {}) {
  const { from, to } = parseDateRange(filters);

  const match = { paymentStatus: "paid" };
  if (from || to) {
    match.paidAt = {};
    if (from) match.paidAt.$gte = from;
    if (to) match.paidAt.$lte = to;
  }

  const rows = await Payment.aggregate([
    { $match: match },
    ...bookingLookupStages(),
    ...scopeMatchStage(actor),
    { $group: { _id: "$paymentMethod", revenue: { $sum: "$amount" }, jobs: { $sum: 1 } } },
  ]);

  const summary = { cash: { revenue: 0, jobs: 0 }, online: { revenue: 0, jobs: 0 } };
  for (const row of rows) {
    if (summary[row._id]) {
      summary[row._id] = { revenue: row.revenue, jobs: row.jobs };
    }
  }

  return summary;
}

export default {
  getFinancialOverview,
  getPlatformUserSummary,
  getRevenueTrend,
  getRevenueByCity,
  getRevenueByCategory,
  getWorkerFinancialSummary,
  getPaymentMethodSummary,
  FinancialReportError,
};
