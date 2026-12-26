import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import { canManageCity, applyCityScope } from "../utils/scope.js";
import { findMatchingWorkers } from "../services/workerMatching.service.js";
import { sendNotification } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * ADMIN BOOKING SERVICE — PHASE 9B
 * ============================================================
 *
 * All business logic for admin booking oversight + worker
 * (re)assignment lives here — controllers/adminBooking.controller.js
 * stays a thin HTTP-shaped wrapper, same split as
 * services/category.service.js / services/settlement.service.js.
 *
 * Deliberately reuses, rather than reimplements:
 *   - Booking's existing `worker` field (no second assignment field)
 *   - Booking's existing STATUSES / lifecycle (no new statuses)
 *   - utils/scope.js for admin city scoping
 *   - services/workerMatching.service.js for worker ranking
 *   - services/notification.service.js + Socket.IO for real-time events
 *
 * A small, typed error (`ServiceError`) is thrown for anything that
 * should map to a specific HTTP status other than 500 — the controller
 * reads `error.status` and responds accordingly, so this file never
 * touches `res` directly.
 * ============================================================
 */

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

// Bookings in one of these states are done — nothing further can be
// operationally changed about who's assigned to them.
const TERMINAL_STATUSES = ["completed", "cancelled", "rejected"];

function clampPage(page) {
  return Math.max(1, parseInt(page, 10) || 1);
}

function clampLimit(limit) {
  return Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit, 10) || DEFAULT_PAGE_SIZE));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidId(id) {
  return typeof id === "string" && mongoose.isValidObjectId(id);
}

/**
 * Confirms the acting admin/super_admin may operate on a booking tied
 * to `city`. super_admin always passes (see canManageCity). A user/
 * worker never reaches this service at all — the route-level
 * `authorize("admin")` (which also lets super_admin through) already
 * blocks them before any controller/service code runs.
 */
function assertCityInScope(actingUser, city) {
  if (actingUser.role === "super_admin") return;
  if (!canManageCity(actingUser, city)) {
    throw new ServiceError(403, "This booking is outside your managed cities");
  }
}

// ============================================================
// 1. ADMIN BOOKING LIST — GET /admin/bookings
// ============================================================

/**
 * Whitelisted, exact-match filters only — never pass raw client query
 * keys straight into a Mongo filter (spec section 4/12).
 */
function buildWhitelistedFilter(query) {
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  // Booking has no separate `service` reference field — `category`
  // (a plain string, e.g. "electrician") is the existing field that
  // plays this role throughout the codebase (see models/Booking.js
  // and booking.controller.js). "service"/"category" query params
  // both map onto it so either name works from the frontend.
  const serviceValue = query.service || query.category;
  if (serviceValue) filter.category = serviceValue;
  if (query.worker && isValidId(query.worker)) filter.worker = query.worker;
  if (query.city) filter.city = query.city;

  if (query.date) {
    const day = new Date(query.date);
    if (!Number.isNaN(day.getTime())) {
      const start = new Date(day.setHours(0, 0, 0, 0));
      const end = new Date(day.setHours(23, 59, 59, 999));
      filter.createdAt = { $gte: start, $lte: end };
    }
  } else if (query.dateFrom || query.dateTo) {
    const range = {};
    if (query.dateFrom) {
      const from = new Date(query.dateFrom);
      if (!Number.isNaN(from.getTime())) range.$gte = from;
    }
    if (query.dateTo) {
      const to = new Date(query.dateTo);
      if (!Number.isNaN(to.getTime())) range.$lte = to;
    }
    if (Object.keys(range).length) filter.createdAt = range;
  }

  return filter;
}

/**
 * Resolves a free-text `search` term into a Mongo filter fragment.
 * Avoids a full collection scan on Booking itself:
 *   - a valid ObjectId is matched directly against `_id` (single
 *     indexed point lookup).
 *   - otherwise, matching User ids are found FIRST (name/phone are
 *     both indexed on User — see models/User.js), then Booking is
 *     queried with `$in` against `user`/`worker`, alongside a plain
 *     regex match on the (small, already-filtered-by-scope) category
 *     string.
 */
async function buildSearchFilter(search) {
  const term = search.trim();
  if (!term) return null;

  // Returns criteria only — the caller ANDs the admin's city scope on top.
  // Returning `{ _id }` with no scope here previously let an admin look up
  // any booking in the platform by its id.
  if (isValidId(term)) {
    return { _id: term };
  }

  const regex = new RegExp(escapeRegex(term), "i");

  const matchingUsers = await User.find({
    role: { $in: ["user", "worker"] },
    $or: [{ name: regex }, { phone: regex }],
  })
    .select("_id")
    .limit(500);

  const userIds = matchingUsers.map((u) => u._id);

  const or = [{ category: regex }];
  if (userIds.length) {
    or.push({ user: { $in: userIds } }, { worker: { $in: userIds } });
  }

  return { $or: or };
}

/**
 * GET /admin/bookings — paginated, filtered, searchable booking list.
 * Admin scope (managedCities) is always applied server-side, never
 * trusted from the query string (spec section 7/12).
 */
export async function getAdminBookings(actingUser, query = {}) {
  const page = clampPage(query.page);
  const limit = clampLimit(query.limit);

  const whitelisted = buildWhitelistedFilter(query);

  let searchCriteria = null;
  if (query.search && String(query.search).trim()) {
    searchCriteria = await buildSearchFilter(String(query.search));
  }

  // Scope is ANDed on top of every criterion (filters + search), so neither a
  // ?city= value nor a search term can widen what the admin can see.
  const filter = applyCityScope(actingUser, "city", { ...whitelisted, ...(searchCriteria || {}) });

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .populate("user", "name phone")
      .populate("worker", "name phone workerProfile.city workerProfile.categories")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Booking.countDocuments(filter),
  ]);

  return {
    bookings,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

// ============================================================
// 2. ADMIN BOOKING DETAILS — GET /admin/bookings/:bookingId
// ============================================================

async function loadBookingOrThrow(bookingId) {
  if (!isValidId(bookingId)) {
    throw new ServiceError(400, "Invalid booking id");
  }
  const booking = await Booking.findById(bookingId)
    .populate("user", "name phone")
    .populate("worker", "name phone workerProfile.city workerProfile.categories workerProfile.rating");
  if (!booking) {
    throw new ServiceError(404, "Booking not found");
  }
  return booking;
}

// Re-reads a booking with the same population loadBookingOrThrow applies,
// so responses keep the shape the admin UI already consumes.
function populatedBookingById(id) {
  return Booking.findById(id)
    .populate("user", "name phone")
    .populate("worker", "name phone workerProfile.city workerProfile.categories workerProfile.rating");
}

/**
 * Conditional write for an admin lifecycle change. Matches only if the
 * booking is still in the state this request validated against, so a
 * transition committed by a worker/customer in the meantime is never
 * overwritten. Returns null when the state moved on.
 */
async function writeIfStillInState(bookingId, expected, $set) {
  return Booking.findOneAndUpdate({ _id: bookingId, ...expected }, { $set }, { returnDocument: "after" })
    .populate("user", "name phone")
    .populate("worker", "name phone workerProfile.city workerProfile.categories workerProfile.rating");
}

async function raceLostError(bookingId, action) {
  const current = await Booking.findById(bookingId).select("status");
  return new ServiceError(409, `Cannot ${action} — the booking changed to '${current?.status || "unknown"}' while you were working on it. Reload and try again.`);
}

export async function getAdminBookingById(actingUser, bookingId) {
  const booking = await loadBookingOrThrow(bookingId);
  assertCityInScope(actingUser, booking.city);
  return booking;
}

// ============================================================
// 3. ADMIN WORKER MATCHING — GET /admin/bookings/:bookingId/matching-workers
// ============================================================
//
// NOTE: this endpoint already exists (Phase 8 —
// controllers/booking.controller.js#getBookingMatchingWorkers, wired
// at this exact path in routes/adminBooking.routes.js). It is left
// untouched here — reused as-is — per the instruction not to
// duplicate the worker-matching algorithm/endpoint.

// ============================================================
// 4. ADMIN ASSIGN / REASSIGN WORKER — PATCH /admin/bookings/:bookingId/assign-worker
// ============================================================

/**
 * Every field this validates is re-derived from the database — never
 * trusted from the request body (spec section 12).
 */
async function loadAndValidateWorker(workerId, booking) {
  if (!isValidId(workerId)) {
    throw new ServiceError(400, "Invalid workerId");
  }

  const worker = await User.findOne({ _id: workerId, role: "worker" });
  if (!worker) {
    throw new ServiceError(404, "Worker not found");
  }
  if (!worker.isActive) {
    throw new ServiceError(400, "This worker is not currently active");
  }
  if (worker.workerProfile?.verificationStatus !== "approved") {
    throw new ServiceError(400, "This worker is not yet approved to accept jobs");
  }
  if (!worker.workerProfile?.isAvailable) {
    throw new ServiceError(400, "This worker is not currently available for new jobs");
  }
  if (!(worker.workerProfile?.categories || []).includes(booking.category)) {
    throw new ServiceError(400, "This worker does not offer the requested service/category");
  }
  if (worker.workerProfile?.city !== booking.city) {
    throw new ServiceError(400, "This worker does not serve the requested city");
  }

  return worker;
}

/**
 * PATCH /admin/bookings/:bookingId/assign-worker
 *
 * Handles BOTH the "assign" and "reassign" cases through one code
 * path: Booking.worker is `required` in this codebase (a booking is
 * never created without a worker — auto-matched or explicitly chosen,
 * see booking.controller.js#createBooking), so any admin write to it
 * is, by construction, a reassignment away from whichever worker is
 * currently on the booking. There is no separate "unassigned" state
 * to special-case.
 */
export async function assignWorkerToBooking(actingUser, bookingId, workerId) {
  const booking = await loadBookingOrThrow(bookingId);
  assertCityInScope(actingUser, booking.city);

  if (TERMINAL_STATUSES.includes(booking.status)) {
    throw new ServiceError(
      409,
      `Cannot assign a worker to a booking in '${booking.status}' state`
    );
  }

  const previousWorker = booking.worker; // populated User doc (may be null-ish only in theory)
  const previousWorkerId = previousWorker?._id?.toString?.() || previousWorker?.toString?.();

  if (previousWorkerId && previousWorkerId === String(workerId)) {
    throw new ServiceError(400, "This worker is already assigned to this booking");
  }

  const newWorker = await loadAndValidateWorker(workerId, booking);

  // Admin scope also covers the worker being pulled in, not just the
  // booking's own city — both already match booking.city by the
  // eligibility check above, so this is a belt-and-braces re-check.
  assertCityInScope(actingUser, newWorker.workerProfile?.city);

  const isReassignment = Boolean(previousWorkerId);

  // Conditional on BOTH the status and the current worker that were
  // validated above, so a concurrent accept/start/complete (or another
  // admin's reassignment) can't be silently overwritten.
  const updated = await writeIfStillInState(
    booking._id,
    { status: booking.status, worker: booking.worker?._id || booking.worker },
    { worker: newWorker._id, updatedBy: actingUser._id }
  );
  if (!updated) {
    throw await raceLostError(booking._id, "reassign this booking");
  }

  await notifyAssignment({ booking: updated, newWorker, previousWorkerId, isReassignment });

  return { booking: updated, isReassignment, previousWorkerId, newWorker };
}

// Kept as a distinct export name too, matching spec section 32's
// function list — same implementation, since this codebase has no
// "unassigned" booking state (see comment above).
export const reassignWorker = assignWorkerToBooking;

async function notifyAssignment({ booking, newWorker, previousWorkerId, isReassignment }) {
  const notifications = [];

  // New worker.
  notifications.push(
    sendNotification({
      recipientId: newWorker._id,
      room: ROOMS.worker(newWorker._id.toString()),
      event: SOCKET_EVENTS.BOOKING_WORKER_ASSIGNED,
      type: NOTIFICATION_TYPES.BOOKING_WORKER_ASSIGNED,
      title: "New Booking Assigned",
      message: "You have been assigned a new service booking.",
      data: {
        bookingId: booking._id,
        category: booking.category,
        city: booking.city,
        scheduledFor: booking.scheduledFor,
      },
    })
  );

  // Customer.
  notifications.push(
    sendNotification({
      recipientId: booking.user._id || booking.user,
      room: ROOMS.user((booking.user._id || booking.user).toString()),
      event: SOCKET_EVENTS.BOOKING_ASSIGNMENT_UPDATED,
      type: NOTIFICATION_TYPES.BOOKING_ASSIGNMENT_UPDATED,
      title: "Worker assigned to your booking",
      message: `${newWorker.name} has been assigned to your booking.`,
      data: { bookingId: booking._id, workerName: newWorker.name },
    })
  );

  // Previous worker — only on an actual reassignment, and without
  // leaking customer data (spec section 18).
  if (isReassignment && previousWorkerId) {
    notifications.push(
      sendNotification({
        recipientId: previousWorkerId,
        room: ROOMS.worker(previousWorkerId),
        event: SOCKET_EVENTS.BOOKING_REASSIGNED,
        type: NOTIFICATION_TYPES.BOOKING_REASSIGNED,
        title: "Booking reassigned",
        message: "This booking has been reassigned to another worker.",
        data: { bookingId: booking._id },
      })
    );
  }

  // Fire-and-forget, same as every other booking notification in this
  // codebase (see booking.controller.js#notifyBookingEvent) — a
  // notification failure must never fail the assignment itself, which
  // has already been committed to the DB by the time this runs.
  await Promise.all(
    notifications.map((p) =>
      p.catch((error) => {
        logger.error("Admin-assignment notification delivery failed", { error: error.message });
      })
    )
  );
}

// ============================================================
// 5. ADMIN CANCEL BOOKING — PATCH /admin/bookings/:bookingId/cancel
// ============================================================

export async function cancelBookingAsAdmin(actingUser, bookingId, reason) {
  const booking = await loadBookingOrThrow(bookingId);
  assertCityInScope(actingUser, booking.city);

  if (TERMINAL_STATUSES.includes(booking.status)) {
    throw new ServiceError(409, `Cannot cancel a booking already in '${booking.status}' state`);
  }

  const workerId = booking.worker?._id || booking.worker;

  // Operational cancellation only — payment/commission state is never
  // touched here (spec sections 21-23). If a refund is ever needed it
  // must go through the existing payment/refund architecture, which
  // this phase does not build.
  // Conditional on the status validated above: a job completed (or
  // otherwise moved on) since this admin loaded it must not be cancelled.
  const updated = await writeIfStillInState(
    booking._id,
    { status: booking.status },
    { status: "cancelled", statusReason: reason || "Cancelled by admin", updatedBy: actingUser._id }
  );
  if (!updated) {
    throw await raceLostError(booking._id, "cancel this booking");
  }
  booking.status = updated.status;
  booking.statusReason = updated.statusReason;
  booking.updatedBy = updated.updatedBy;

  const customerId = booking.user?._id || booking.user;
  for (const [recipientId, room, message] of [
    [workerId, ROOMS.worker, "An admin cancelled a booking assigned to you."],
    [customerId, ROOMS.user, "An admin cancelled your booking."],
  ]) {
    if (!recipientId) continue;
    sendNotification({
      recipientId,
      room: room(recipientId.toString()),
      event: SOCKET_EVENTS.BOOKING_CANCELLED,
      type: NOTIFICATION_TYPES.BOOKING_CANCELLED,
      title: "Booking cancelled",
      message,
      data: { bookingId: booking._id, status: booking.status },
    }).catch((error) => {
      logger.error("Notification delivery failed", { event: SOCKET_EVENTS.BOOKING_CANCELLED, error: error.message });
    });
  }

  return booking;
}

// ============================================================
// EXPORTED PURE HELPERS (unit-testable without a DB — see
// services/__tests__/adminBooking.service.unit.test.js)
// ============================================================
export const _internal = {
  clampPage,
  clampLimit,
  buildWhitelistedFilter,
  escapeRegex,
  isValidId,
  TERMINAL_STATUSES,
};

export { findMatchingWorkers };

export default {
  ServiceError,
  getAdminBookings,
  getAdminBookingById,
  assignWorkerToBooking,
  reassignWorker,
  cancelBookingAsAdmin,
};
