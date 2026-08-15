import Booking, { BOOKING_STATUSES } from "../models/Booking.js";
import Complaint, { COMPLAINT_STATUSES } from "../models/Complaint.js";
import Payment from "../models/Payment.js";
import Review from "../models/Review.js";
import Service from "../models/Service.js";
import User from "../models/User.js";
import { cityScopeFilter } from "../utils/scope.js";
import { getFinancialOverview, getRevenueTrend, getPlatformUserSummary } from "./financialReport.service.js";

/**
 * ============================================================
 * DASHBOARD + ANALYTICS SERVICE — PHASE 9D
 * ============================================================
 *
 * All business logic for the Admin/Super Admin operational dashboard
 * lives here — controllers/dashboard.controller.js stays a thin
 * HTTP-shaped wrapper, same split as every other service in this
 * codebase (services/complaint.service.js, services/adminBooking.service.js,
 * services/financialReport.service.js).
 *
 * REUSE, NOT REBUILD (spec sections 1, 9-20, 31):
 *   - Commission/revenue figures: services/financialReport.service.js
 *     (getFinancialOverview / getRevenueTrend / getPlatformUserSummary)
 *     — never recalculated here.
 *   - Admin city scope: utils/scope.js (cityScopeFilter) — the exact
 *     same helper every other admin-scoped service already uses.
 *   - Booking/Complaint statuses: imported directly from their models
 *     (BOOKING_STATUSES / COMPLAINT_STATUSES) — never a hand-typed,
 *     possibly-stale list (spec section 9/16).
 *
 * READ ONLY (spec sections 19, 25, 26, 37): nothing in this file ever
 * calls .save()/.updateOne()/.create() — every export only aggregates
 * and returns.
 *
 * PERFORMANCE (spec section 34): every number comes from a MongoDB
 * aggregation ($group/$facet/$count) against the existing collections.
 * Nothing here loads a full collection into Node and loops over it.
 * ============================================================
 */

export class DashboardError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "DashboardError";
    this.statusCode = statusCode;
  }
}

// ------------------------------------------------------------
// shared helpers
// ------------------------------------------------------------

const RANGE_DAYS = { "7d": 7, "30d": 30 };
const DEFAULT_RANGE = "7d";
const MAX_CUSTOM_RANGE_DAYS = 90; // spec section 21 — don't allow unbounded/expensive custom ranges
const TOP_LIST_LIMIT = 10; // top services / top worker performers (spec sections 11, 14)

function startOfUTCDay(date = new Date()) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function parseFilterDate(value, label) {
  if (value === undefined || value === null || value === "") return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DashboardError(`Invalid '${label}' date`, 400);
  }
  return date;
}

/**
 * Resolves the { from, to } window used by the analytics endpoint
 * (spec sections 10, 21, 22). Supports either:
 *   - ?range=7d | ?range=30d           (predefined windows)
 *   - ?from=&to=                        (custom range, validated,
 *                                        capped at MAX_CUSTOM_RANGE_DAYS)
 * Never both silently combined — an explicit from/to always wins over
 * `range` so "custom date range" (spec section 21) is unambiguous.
 */
export function resolveAnalyticsRange({ range, from, to } = {}) {
  const parsedFrom = parseFilterDate(from, "from");
  const parsedTo = parseFilterDate(to, "to");

  if (parsedFrom || parsedTo) {
    const resolvedTo = parsedTo || new Date();
    const resolvedFrom = parsedFrom || startOfUTCDay(resolvedTo);

    if (resolvedFrom > resolvedTo) {
      throw new DashboardError("'from' date must not be after 'to' date", 400);
    }

    const spanMs = resolvedTo.getTime() - resolvedFrom.getTime();
    const spanDays = spanMs / (24 * 60 * 60 * 1000);
    if (spanDays > MAX_CUSTOM_RANGE_DAYS) {
      throw new DashboardError(`Custom date range cannot exceed ${MAX_CUSTOM_RANGE_DAYS} days`, 400);
    }

    return { range: "custom", from: resolvedFrom, to: resolvedTo };
  }

  const resolvedRange = range || DEFAULT_RANGE;
  if (!RANGE_DAYS[resolvedRange]) {
    throw new DashboardError(`range must be one of: ${Object.keys(RANGE_DAYS).join(", ")}`, 400);
  }

  const resolvedTo = new Date();
  const fromDate = startOfUTCDay(resolvedTo);
  fromDate.setUTCDate(fromDate.getUTCDate() - (RANGE_DAYS[resolvedRange] - 1));

  return { range: resolvedRange, from: fromDate, to: resolvedTo };
}

/**
 * Every Payment/Review pipeline needs booking.city (to apply admin
 * scope) but that lives on Booking, not Payment/Review — same join
 * services/financialReport.service.js already relies on for the exact
 * same reason. Kept here as a small, generic Mongo idiom (not
 * duplicated *business logic* — see file header) since
 * financialReport.service.js does not export its private version.
 */
function bookingLookupStages(localField = "booking") {
  return [
    { $lookup: { from: "bookings", localField, foreignField: "_id", as: "bookingDoc" } },
    { $unwind: { path: "$bookingDoc", preserveNullAndEmptyArrays: true } },
  ];
}

function scopeMatchStage(actor, fieldPath = "bookingDoc.city") {
  const filter = cityScopeFilter(actor, fieldPath);
  return Object.keys(filter).length ? [{ $match: filter }] : [];
}

function isSuperAdmin(actor) {
  return actor?.role === "super_admin";
}

// ------------------------------------------------------------
// WORKER counts — reused by both the dashboard KPIs and worker
// analytics (spec sections 3, 4, 13) so the two never disagree
// (spec section 38).
// ------------------------------------------------------------
async function getWorkerCounts(actor) {
  const match = { role: "worker", ...cityScopeFilter(actor, "workerProfile.city") };

  const [result] = await User.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ["$workerProfile.verificationStatus", "pending"] }, 1, 0] } },
        underReview: { $sum: { $cond: [{ $eq: ["$workerProfile.verificationStatus", "under_review"] }, 1, 0] } },
        approved: { $sum: { $cond: [{ $eq: ["$workerProfile.verificationStatus", "approved"] }, 1, 0] } },
        rejected: { $sum: { $cond: [{ $eq: ["$workerProfile.verificationStatus", "rejected"] }, 1, 0] } },
        suspended: { $sum: { $cond: [{ $eq: ["$workerProfile.verificationStatus", "suspended"] }, 1, 0] } },
        available: { $sum: { $cond: [{ $eq: ["$workerProfile.isAvailable", true] }, 1, 0] } },
        unavailable: { $sum: { $cond: [{ $eq: ["$workerProfile.isAvailable", false] }, 1, 0] } },
        // "Active" workers = verified AND currently accepting jobs — same
        // definition services/financialReport.service.js#getPlatformUserSummary
        // already uses, kept identical so the two numbers never disagree.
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

  return {
    total: result?.total || 0,
    pending: result?.pending || 0,
    underReview: result?.underReview || 0,
    approved: result?.approved || 0,
    rejected: result?.rejected || 0,
    suspended: result?.suspended || 0,
    available: result?.available || 0,
    unavailable: result?.unavailable || 0,
    active: result?.active || 0,
  };
}

// ------------------------------------------------------------
// BOOKING counts (today + by status) — spec sections 3, 4, 9.
// A single $facet pass over Booking rather than one query per number
// (spec section 34).
// ------------------------------------------------------------
async function getBookingCounts(actor) {
  const scopeFilter = cityScopeFilter(actor, "city");
  const today = startOfUTCDay();

  const [result] = await Booking.aggregate([
    { $match: scopeFilter },
    {
      $facet: {
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        today: [{ $match: { createdAt: { $gte: today } } }, { $count: "count" }],
      },
    },
  ]);

  const byStatus = {};
  for (const status of BOOKING_STATUSES) byStatus[status] = 0;
  for (const row of result?.byStatus || []) {
    if (row._id in byStatus) byStatus[row._id] = row.count;
  }

  return {
    today: result?.today?.[0]?.count || 0,
    byStatus,
  };
}

// ------------------------------------------------------------
// COMPLAINT counts — spec sections 3, 4, 16.
// ------------------------------------------------------------
async function getComplaintCounts(actor) {
  const scopeFilter = cityScopeFilter(actor, "city");

  const [result] = await Complaint.aggregate([
    { $match: scopeFilter },
    {
      $facet: {
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        byPriority: [
          { $match: { priority: { $in: ["high", "urgent"] }, status: { $nin: ["resolved", "closed"] } } },
          { $group: { _id: "$priority", count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const byStatus = {};
  for (const status of COMPLAINT_STATUSES) byStatus[status] = 0;
  for (const row of result?.byStatus || []) {
    if (row._id in byStatus) byStatus[row._id] = row.count;
  }

  const byPriority = { high: 0, urgent: 0 };
  for (const row of result?.byPriority || []) {
    if (row._id in byPriority) byPriority[row._id] = row.count;
  }

  return { byStatus, byPriority, open: byStatus.open };
}

// ------------------------------------------------------------
// PAYMENT overview — spec sections 3, 4, 17, 19. Reads Payment
// directly (the same source of truth financialReport.service.js and
// commission.service.js already treat it as) — never recalculates a
// payment's own amount/status.
// ------------------------------------------------------------
async function getPaymentOverview(actor) {
  const [result] = await Payment.aggregate([
    ...bookingLookupStages(),
    ...scopeMatchStage(actor),
    {
      $facet: {
        byStatus: [{ $group: { _id: "$paymentStatus", count: { $sum: 1 }, amount: { $sum: "$amount" } } }],
        cashPending: [
          { $match: { paymentMethod: "cash", paymentStatus: "pending" } },
          { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount" } } },
        ],
        // Cash commission collected from the customer but not yet
        // remitted to the platform (spec section 19) — mirrors exactly
        // the same match services/settlement.service.js#getDueCommissions
        // uses, so the two numbers can never disagree (spec section 38).
        cashCommission: [
          { $match: { paymentMethod: "cash", paymentStatus: "paid" } },
          {
            $group: {
              _id: "$commissionStatus",
              amount: { $sum: "$commissionAmount" },
            },
          },
        ],
      },
    },
  ]);

  const byStatus = { pending: 0, processing: 0, paid: 0, failed: 0, cancelled: 0, refunded: 0 };
  const amountByStatus = { pending: 0, processing: 0, paid: 0, failed: 0, cancelled: 0, refunded: 0 };
  for (const row of result?.byStatus || []) {
    if (row._id in byStatus) {
      byStatus[row._id] = row.count;
      amountByStatus[row._id] = row.amount;
    }
  }

  const cashCommission = { due: 0, settled: 0 };
  for (const row of result?.cashCommission || []) {
    if (row._id in cashCommission) cashCommission[row._id] = row.amount;
  }

  return {
    countByStatus: byStatus,
    amountByStatus,
    totalPaymentAmount: amountByStatus.paid,
    pendingPayments: byStatus.pending,
    successfulPayments: byStatus.paid,
    failedPayments: byStatus.failed,
    cashPayments: {
      pendingCount: result?.cashPending?.[0]?.count || 0,
      pendingAmount: result?.cashPending?.[0]?.amount || 0,
    },
    cashSettlement: {
      commissionPending: cashCommission.due,
      commissionSettled: cashCommission.settled,
    },
  };
}

// ------------------------------------------------------------
// getAdminDashboardStats / getSuperAdminDashboardStats
// GET /api/v1/admin/dashboard (spec sections 3, 4, 7, 8)
// ------------------------------------------------------------

/**
 * Single entry point for the dashboard endpoint — dispatches on
 * actor.role so a single route/controller can serve both dashboards
 * (spec section 8), exactly like financialReport.service.js's
 * getFinancialOverview already does for /admin/financial/overview.
 */
export async function getDashboardStats(actor) {
  return isSuperAdmin(actor) ? getSuperAdminDashboardStats(actor) : getAdminDashboardStats(actor);
}

export async function getAdminDashboardStats(actor) {
  const managedCities = actor.adminProfile?.managedCities || [];

  const [workers, bookings, complaints, payments, financial] = await Promise.all([
    getWorkerCounts(actor),
    getBookingCounts(actor),
    getComplaintCounts(actor),
    getPaymentOverview(actor),
    getFinancialOverview(actor, {}),
  ]);

  // "Total Users" (customers) — customers have no `city` field of
  // their own (see models/User.js), so a city-scoped admin's user
  // count is derived from DISTINCT customers who have at least one
  // booking within the admin's managedCities. Documented interpretation
  // (same spirit as the documented default in utils/scope.js) rather
  // than an invented field — the alternative (no per-city user count
  // at all) is strictly less useful and nothing in the existing schema
  // gives a more direct answer.
  const [distinctUsersResult] = await Booking.aggregate([
    { $match: cityScopeFilter(actor, "city") },
    { $group: { _id: "$user" } },
    { $count: "count" },
  ]);

  return {
    scope: "city",
    managedCities,
    generatedAt: new Date(),
    users: { total: distinctUsersResult?.count || 0 },
    workers,
    bookings: {
      today: bookings.today,
      pending: bookings.byStatus.pending,
      accepted: bookings.byStatus.accepted,
      inProgress: bookings.byStatus.in_progress,
      completed: bookings.byStatus.completed,
      cancelled: bookings.byStatus.cancelled,
      rejected: bookings.byStatus.rejected,
    },
    complaints: { open: complaints.open, byStatus: complaints.byStatus, byPriority: complaints.byPriority },
    payments: {
      pending: payments.pendingPayments,
      cashPending: payments.cashPayments.pendingCount,
    },
    commission: {
      pending: financial.current.commissionDue,
      settled: financial.current.commissionSettled,
    },
  };
}

export async function getSuperAdminDashboardStats(actor) {
  const [workers, bookings, complaints, payments, financial, platform, serviceCounts] = await Promise.all([
    getWorkerCounts(actor),
    getBookingCounts(actor),
    getComplaintCounts(actor),
    getPaymentOverview(actor),
    getFinancialOverview(actor, {}),
    getPlatformUserSummary(),
    getServiceCounts(),
  ]);

  return {
    scope: "global",
    generatedAt: new Date(),
    users: { total: platform.totalUsers },
    admins: { total: platform.totalAdmins },
    workers,
    services: serviceCounts,
    bookings: {
      today: bookings.today,
      pending: bookings.byStatus.pending,
      accepted: bookings.byStatus.accepted,
      inProgress: bookings.byStatus.in_progress,
      completed: bookings.byStatus.completed,
      cancelled: bookings.byStatus.cancelled,
      rejected: bookings.byStatus.rejected,
    },
    complaints: { open: complaints.open, byStatus: complaints.byStatus, byPriority: complaints.byPriority },
    revenue: {
      total: financial.lifetime.totalRevenue,
      workerEarnings: financial.lifetime.workerEarnings,
      platformCommission: financial.lifetime.platformCommission,
    },
    commission: {
      pending: financial.current.commissionDue,
      settled: financial.current.commissionSettled,
    },
    cashSettlement: {
      pending: payments.cashSettlement.commissionPending,
      settled: payments.cashSettlement.commissionSettled,
    },
  };
}

async function getServiceCounts() {
  const [result] = await Service.aggregate([
    { $group: { _id: null, total: { $sum: 1 }, active: { $sum: { $cond: ["$isActive", 1, 0] } } } },
  ]);
  return { total: result?.total || 0, active: result?.active || 0 };
}

// ------------------------------------------------------------
// ANALYTICS — GET /api/v1/admin/analytics (spec sections 9-23)
// A single aggregated endpoint (spec section 22) rather than ten
// narrow ones — internally still one focused function per concern so
// each stays readable and independently testable.
// ------------------------------------------------------------

/**
 * GET /admin/analytics?range=7d|30d&from=&to=
 * Returns booking/service/worker/complaint/payment/commission
 * analytics in one response (spec section 22). Super admin additionally
 * gets city-level breakdowns (spec section 23).
 */
export async function getAnalytics(actor, filters = {}) {
  const { range, from, to } = resolveAnalyticsRange(filters);

  const [bookingAnalytics, serviceAnalytics, workerAnalytics, complaintAnalytics, reviewAnalytics, revenueTrend] =
    await Promise.all([
      getBookingAnalytics(actor, { from, to }),
      getServiceAnalytics(actor, { from, to }),
      getWorkerAnalytics(actor),
      getComplaintCounts(actor),
      getReviewAnalytics(actor),
      getRevenueTrend(actor, { from: from.toISOString(), to: to.toISOString(), groupBy: "daily" }),
    ]);

  const paymentOverview = await getPaymentOverview(actor);
  const financial = await getFinancialOverview(actor, {});

  const result = {
    range,
    from,
    to,
    bookings: bookingAnalytics,
    services: serviceAnalytics,
    workers: workerAnalytics,
    complaints: {
      byStatus: complaintAnalytics.byStatus,
      highPriority: complaintAnalytics.byPriority.high,
      urgent: complaintAnalytics.byPriority.urgent,
    },
    reviews: reviewAnalytics,
    payments: {
      totalAmount: paymentOverview.totalPaymentAmount,
      countByStatus: paymentOverview.countByStatus,
      amountByStatus: paymentOverview.amountByStatus,
      cash: paymentOverview.cashPayments,
    },
    commission: {
      due: financial.current.commissionDue,
      settled: financial.current.commissionSettled,
      outstanding: financial.current.outstandingCommission,
    },
    cashSettlement: paymentOverview.cashSettlement,
    revenueTrend: revenueTrend.trend,
  };

  if (isSuperAdmin(actor)) {
    result.cityAnalytics = await getCityAnalytics({ from, to });
  }

  return result;
}

/**
 * Booking status breakdown + day-by-day trend (spec sections 9, 10).
 */
async function getBookingAnalytics(actor, { from, to }) {
  const scopeFilter = cityScopeFilter(actor, "city");

  const statusRows = await Booking.aggregate([
    { $match: scopeFilter },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const byStatus = {};
  for (const status of BOOKING_STATUSES) byStatus[status] = 0;
  for (const row of statusRows || []) {
    if (row._id in byStatus) byStatus[row._id] = row.count;
  }

  const trendRows = await Booking.aggregate([
    { $match: { ...scopeFilter, createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: "$_id", count: 1 } },
  ]);

  return { byStatus, trend: trendRows };
}

/**
 * Top services by booking count (spec section 11). Groups on the
 * existing `Booking.category` string field — the same field every
 * other part of the codebase (worker matching, booking creation,
 * financialReport.service.js#getRevenueByCategory) already treats as
 * the service identifier; no new field or Service-catalog join is
 * introduced.
 */
async function getServiceAnalytics(actor, { from, to }) {
  const scopeFilter = cityScopeFilter(actor, "city");

  const rows = await Booking.aggregate([
    { $match: { ...scopeFilter, createdAt: { $gte: from, $lte: to } } },
    { $group: { _id: "$category", bookingCount: { $sum: 1 } } },
    { $sort: { bookingCount: -1 } },
    { $limit: TOP_LIST_LIMIT },
    { $project: { _id: 0, service: "$_id", bookingCount: 1 } },
  ]);

  return { top: rows };
}

/**
 * Worker counts (reused from getWorkerCounts) + top performers by
 * completed jobs / rating (spec sections 13, 14). Reuses
 * workerProfile.completedJobs/rating/reviewCount — figures already
 * maintained by services/review.service.js#recalculateWorkerRating and
 * the booking-completion flow — never recomputed here.
 */
async function getWorkerAnalytics(actor) {
  const counts = await getWorkerCounts(actor);

  const match = { role: "worker", ...cityScopeFilter(actor, "workerProfile.city") };
  const topWorkers = await User.find(match)
    .select("name workerProfile.rating workerProfile.completedJobs workerProfile.reviewCount workerProfile.city")
    .sort({ "workerProfile.completedJobs": -1, "workerProfile.rating": -1 })
    .limit(TOP_LIST_LIMIT)
    .lean();

  return {
    counts,
    topPerformers: topWorkers.map((w) => ({
      workerId: w._id,
      name: w.name,
      city: w.workerProfile?.city,
      completedJobs: w.workerProfile?.completedJobs || 0,
      rating: w.workerProfile?.rating || 0,
      reviewCount: w.workerProfile?.reviewCount || 0,
    })),
  };
}

/**
 * Platform-wide average rating + 1-5 star distribution (spec section
 * 15), scoped to the admin's managed cities via the same
 * booking-lookup join financialReport.service.js relies on (Review has
 * no `city` field of its own — it is booking-derived, same as
 * Complaint documents its `city` denormalization).
 */
async function getReviewAnalytics(actor) {
  const [result] = await Review.aggregate([
    { $match: { isVisible: true } },
    ...bookingLookupStages(),
    ...scopeMatchStage(actor),
    {
      $group: {
        _id: null,
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
        five: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
        four: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
        three: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
        two: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
        one: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
      },
    },
  ]);

  return {
    averageRating: result ? Math.round(result.averageRating * 10) / 10 : 0,
    reviewCount: result?.reviewCount || 0,
    distribution: {
      5: result?.five || 0,
      4: result?.four || 0,
      3: result?.three || 0,
      2: result?.two || 0,
      1: result?.one || 0,
    },
  };
}

/**
 * Super-admin-only: users/workers/bookings by city (spec section 12,
 * 23). Booking.city is the authoritative city field (spec section 12
 * — "do not create a new city field if one already exists"), same one
 * every other admin-scoped query in this file already filters on.
 */
async function getCityAnalytics({ from, to }) {
  const [bookingsByCity, workersByCity] = await Promise.all([
    Booking.aggregate([
      { $match: { createdAt: { $gte: from, $lte: to } } },
      { $group: { _id: "$city", bookingCount: { $sum: 1 } } },
      { $sort: { bookingCount: -1 } },
      { $project: { _id: 0, city: "$_id", bookingCount: 1 } },
    ]),
    User.aggregate([
      { $match: { role: "worker", "workerProfile.city": { $exists: true, $ne: "" } } },
      { $group: { _id: "$workerProfile.city", workerCount: { $sum: 1 } } },
      { $sort: { workerCount: -1 } },
      { $project: { _id: 0, city: "$_id", workerCount: 1 } },
    ]),
  ]);

  return { bookingsByCity, workersByCity };
}

export const _internal = {
  resolveAnalyticsRange,
  startOfUTCDay,
  RANGE_DAYS,
  MAX_CUSTOM_RANGE_DAYS,
  TOP_LIST_LIMIT,
};

export default {
  getDashboardStats,
  getAdminDashboardStats,
  getSuperAdminDashboardStats,
  getAnalytics,
  resolveAnalyticsRange,
  DashboardError,
};
