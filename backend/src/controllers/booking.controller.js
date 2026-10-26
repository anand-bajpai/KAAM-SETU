import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import User from "../models/User.js";
import { cityScopeFilter, canManageCity, applyCityScope } from "../utils/scope.js";
import { sendNotification, notifyAdminsForCity } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import { findMatchingWorkers } from "../services/workerMatching.service.js";
import logger from "../utils/logger.js";
import { parseBookingPrice } from "../utils/bookingPrice.js";
import { resolveCategory } from "../services/categoryResolver.service.js";
import { PUBLIC_PROJECTION } from "../services/workerSearch.service.js";

/** Statuses that still count as an open request for duplicate detection. */
const OPEN_BOOKING_STATUSES = ["pending", "accepted", "in_progress"];
/** How far back an identical request is treated as a retry of the same booking. */
const DUPLICATE_BOOKING_WINDOW_MS = 10 * 60 * 1000;

/**
 * Splits a Date into the separate scheduledDate / scheduledTime strings
 * the real-time payload spec calls for (Booking itself only stores the
 * combined `scheduledFor` — see models/Booking.js). Booking events are
 * emitted AFTER the DB write already succeeded (see each call site
 * below) — Socket.IO here only announces state that is already committed.
 */
function splitScheduledFor(scheduledFor) {
  if (!scheduledFor) return { scheduledDate: undefined, scheduledTime: undefined };
  const iso = new Date(scheduledFor).toISOString();
  return { scheduledDate: iso.slice(0, 10), scheduledTime: iso.slice(11, 16) };
}

/**
 * Fire-and-forget wrapper around sendNotification. Booking state has
 * already been committed by the time every call site below runs this —
 * a notification/DB/socket error here must never fail the booking
 * request itself, so we log and swallow instead of awaiting inline.
 */
function notifyBookingEvent(payload) {
  sendNotification(payload).catch((error) => {
    logger.error("Notification delivery failed", { event: payload.event, error: error.message });
  });
}

/** How long a quick job stays open for a worker to accept (minutes). */
const QUICK_JOB_OFFER_MINUTES = Number(process.env.QUICK_JOB_OFFER_MINUTES) || 5;

/**
 * Free-text reason from a customer (cancel) or worker (reject). Stored trimmed
 * and capped; anything that is not text is dropped instead of being saved.
 */
export const MAX_STATUS_REASON_LENGTH = 500;
export function cleanStatusReason(raw) {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, MAX_STATUS_REASON_LENGTH) : undefined;
}

export function isQuickJobOfferExpired(booking, now = new Date()) {
  return Boolean(booking.quickJob && booking.quickJobExpiresAt && new Date(booking.quickJobExpiresAt) <= now);
}

/**
 * ============================================================
 * WORKER ELIGIBILITY / MATCHING
 * ============================================================
 *
 * A worker is eligible for a booking only when ALL of the following
 * hold (see also listPublicWorkers in worker.controller.js, which
 * uses the same rules for the public "browse workers" listing):
 *
 *   - role === "worker"
 *   - isActive === true
 *   - workerProfile.verificationStatus === "approved"
 *   - workerProfile.isAvailable === true
 *   - workerProfile.categories contains the requested category
 *   - workerProfile.city matches the booking city
 *
 * NOTE: workerProfile.isVerified does not exist anywhere in this
 * codebase and must never be used — verificationStatus is the only
 * source of truth for whether a worker may take jobs.
 * ============================================================
 */
function eligibleWorkerFilter({ category, city }) {
  return {
    role: "worker",
    isActive: true,
    "workerProfile.verificationStatus": "approved",
    "workerProfile.isAvailable": true,
    "workerProfile.categories": category,
    "workerProfile.city": city,
  };
}

/**
 * Returns eligible workers for a category/city, ranked by:
 *   1. highest rating
 *   2. most completed jobs
 * (both are tie-breakers on top of the hard eligibility filter above —
 * availability is already guaranteed by the filter itself).
 */
/**
 * Which worker fields a booking response may carry (Phase 19, completing Phase 18).
 *
 * Booking parties (the customer and the assigned worker) and admins without
 * manage_workers get the public allow-list, plus the contact phone the booking
 * UI shows once a worker is assigned. Only super_admin and admins holding
 * manage_workers get the full staff profile, which is the same rule
 * GET /workers/:id applies. Scope is enforced by the booking handlers themselves.
 */
// Statuses in which a worker may see the customer's address (Phase 5). Before acceptance the
// request only tells the worker the service, city, and time; the address and phone come with acceptance.
const WORKER_ADDRESS_STATUSES = new Set(["accepted", "in_progress", "completed"]);

/** The booking as a worker is allowed to see it. Customer and admin views are not affected. */
export function bookingForWorker(booking) {
  const obj = typeof booking.toObject === "function" ? booking.toObject() : { ...booking };
  const visible = WORKER_ADDRESS_STATUSES.has(obj.status);
  obj.addressVisible = visible;
  if (!visible) {
    delete obj.address;
    if (obj.user && typeof obj.user === "object") {
      obj.user = { _id: obj.user._id, name: obj.user.name };
    }
  }
  return obj;
}

export function bookingWorkerSelect(requester) {
  const canViewStaffProfile = Boolean(requester?.hasPermission?.("manage_workers"));
  return canViewStaffProfile ? "name phone workerProfile" : `phone ${PUBLIC_PROJECTION}`;
}

async function findEligibleWorkers({ category, city }, { limit, select = "name phone workerProfile" } = {}) {
  let query = User.find(eligibleWorkerFilter({ category, city })).select(select);

  query = query.sort({ "workerProfile.rating": -1, "workerProfile.completedJobs": -1 });

  if (limit) query = query.limit(limit);

  return query;
}

/**
 * Explains why a conditional lifecycle update matched nothing. A booking
 * can be reassigned between the authorization read and the write; that is
 * reported as 409 (the worker no longer holds it) rather than as a generic
 * invalid-state 400.
 */
async function explainLostTransition(bookingId, authorizedWorkerId, verb) {
  const current = await Booking.findById(bookingId).select("status worker");
  if (current && authorizedWorkerId && String(current.worker) !== String(authorizedWorkerId)) {
    return {
      status: 409,
      message: "This booking was reassigned to another worker while your request was in progress",
    };
  }
  return {
    status: 400,
    message: `Cannot ${verb} a booking in '${current?.status || "unknown"}' state`,
  };
}

/**
 * GET /api/v1/bookings/eligible-workers?category=&city=
 * User only. Lets a customer see who is currently eligible for a
 * category/city combination before (or instead of) letting the system
 * auto-assign someone — powers a "choose your worker" step in the UI.
 */
export async function listEligibleWorkers(req, res, next) {
  try {
    const { category, city } = req.query;

    if (!category || !city) {
      return res.status(400).json({ success: false, message: "category and city are required" });
    }

    // The picker shows name, rating and completed jobs only. Full profiles and
    // unassigned workers' phone numbers are not sent to customers (Phase 19).
    const workers = await findEligibleWorkers({ category, city }, { select: PUBLIC_PROJECTION });
    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * Combines separate scheduledDate ("2026-08-20") and scheduledTime
 * ("14:00") fields into a single Date, or falls back to an already
 * combined `scheduledFor` if that's what was sent instead. Returns
 * `undefined` if neither was provided (scheduling is optional),
 * or `null` if what was provided doesn't parse / is in the past.
 */
/**
 * KaamSetu serves Indian cities and the mobile app sends the customer's
 * wall-clock date and time with no offset. Those naive values must be read
 * as India Standard Time, not as the server's local zone (Render runs in UTC
 * by default, which would shift a 10:00 IST booking to 15:30 IST).
 */
export const BUSINESS_UTC_OFFSET = "+05:30";
const NAIVE_DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?)?$/;

/** Parses a booking date/time; naive strings are interpreted in BUSINESS_UTC_OFFSET. */
export function parseBusinessDateTime(value) {
  if (typeof value !== "string") return new Date(value);
  const trimmed = value.trim();
  const match = NAIVE_DATE_TIME.exec(trimmed);
  if (!match) return new Date(trimmed); // already carries Z or +hh:mm, or is not a date
  const [, date, hourMinute = "00:00", seconds = ":00"] = match;
  return new Date(`${date}T${hourMinute}${seconds}${BUSINESS_UTC_OFFSET}`);
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the booking Date, undefined when no schedule was given, or null when
 * the schedule is not valid. A date-only request is valid for the rest of that
 * day (in business time), so "today, no time chosen" is accepted before midnight.
 */
export function resolveScheduledFor({ scheduledFor, scheduledDate, scheduledTime }) {
  let value = scheduledFor;
  let dateOnly = false;

  if (!value && scheduledDate) {
    if (scheduledTime) {
      value = `${scheduledDate}T${scheduledTime}`;
    } else {
      value = scheduledDate;
      dateOnly = true;
    }
  }

  if (!value) return undefined;

  const parsed = parseBusinessDateTime(value);
  if (Number.isNaN(parsed.getTime())) return null;

  const latestValidMs = dateOnly ? parsed.getTime() + ONE_DAY_MS - 1 : parsed.getTime();
  if (latestValidMs < Date.now()) return null;

  return parsed;
}

/**
 * POST /api/v1/bookings
 * User only.
 *
 * Two ways a booking can end up with a worker:
 *   1. Caller passes `workerId` explicitly (the product supports a
 *      customer picking a specific worker, e.g. from
 *      GET /bookings/eligible-workers or a worker's public profile) —
 *      that worker is validated against the same eligibility rules
 *      used everywhere else.
 *   2. Caller omits `workerId` — the system auto-matches the best
 *      eligible worker for the category/city (highest rating, then
 *      most completed jobs).
 *
 * Either way, `user` always comes from the authenticated session
 * (req.user._id) — never trusted from the request body.
 */
export async function createBooking(req, res, next) {
  try {
    const { workerId, description, address, city, scheduledDate, scheduledTime } = req.body;
    let category = req.body.category;
    const scheduledForRaw = req.body.scheduledFor;
    const quickJob = req.body.quickJob === true;

    if (!category || !description || !address || !city || !(scheduledDate || scheduledForRaw)) {
      return res.status(400).json({
        success: false,
        message: "category, description, address, city and scheduledDate are required",
      });
    }

    // Customers who signed in with a phone number add their name and email at
    // booking time. The booking is not created until both are on the account.
    if (!req.user.name || !req.user.email) {
      return res.status(400).json({
        success: false,
        message: "Add your name and email before booking.",
      });
    }

    // Canonical category (slug) — same value workers are stored under.
    const categoryResult = await resolveCategory(category);
    if (!categoryResult.ok) {
      return res.status(400).json({ success: false, message: categoryResult.message });
    }
    category = categoryResult.category;

    const scheduledFor = resolveScheduledFor({ scheduledFor: scheduledForRaw, scheduledDate, scheduledTime });
    if (scheduledFor === null) {
      return res.status(400).json({
        success: false,
        message: "scheduledDate/scheduledTime must be a valid date/time in the future",
      });
    }

    // Duplicate guard. A retry after a timeout or dropped connection re-sends the
    // same request. If this customer already has an open request for the same
    // category, city, address and slot, return that booking instead of creating
    // a second one (the response is still a success, so the retry shows as sent).
    const existingOpen = await Booking.findOne({
      user: req.user._id,
      category,
      city,
      address,
      scheduledFor,
      status: { $in: OPEN_BOOKING_STATUSES },
      createdAt: { $gte: new Date(Date.now() - DUPLICATE_BOOKING_WINDOW_MS) },
    })
      .sort({ createdAt: -1 })
      .lean();
    if (existingOpen) {
      return res.status(200).json({ success: true, duplicate: true, booking: existingOpen });
    }

    let worker;

    if (workerId) {
      if (!mongoose.isValidObjectId(workerId)) {
        return res.status(400).json({ success: false, message: "Invalid workerId" });
      }

      worker = await User.findOne({ _id: workerId, role: "worker" });
      if (!worker) {
        return res.status(404).json({ success: false, message: "Worker not found" });
      }
      if (!worker.isActive) {
        return res.status(400).json({ success: false, message: "This worker is not currently active" });
      }
      if (worker.workerProfile?.verificationStatus !== "approved") {
        return res.status(400).json({ success: false, message: "This worker is not yet approved to accept jobs" });
      }
      if (!worker.workerProfile?.isAvailable) {
        return res.status(400).json({ success: false, message: "This worker is not currently available for new jobs" });
      }
      if (!(worker.workerProfile?.categories || []).includes(category)) {
        return res.status(400).json({ success: false, message: "This worker does not offer the requested category" });
      }
      if (worker.workerProfile?.city !== city) {
        return res.status(400).json({ success: false, message: "This worker does not serve the requested city" });
      }
    } else {
      // Automatic matching — best-ranked eligible worker for this
      // category/city. See findEligibleWorkers() above.
      const [bestMatch] = await findEligibleWorkers({ category, city }, { limit: 1 });
      if (!bestMatch) {
        return res.status(404).json({
          success: false,
          message: "No available workers were found for this category and city right now",
        });
      }
      worker = bestMatch;
    }

    const booking = await Booking.create({
      user: req.user._id,
      worker: worker._id,
      category,
      description,
      address,
      city,
      scheduledFor,
      ...(quickJob
        ? { quickJob: true, quickJobExpiresAt: new Date(Date.now() + QUICK_JOB_OFFER_MINUTES * 60 * 1000) }
        : {}),
    });

    // Real-time notification AFTER the DB write succeeded — never before.
    // Only category/city/schedule/address go out here, no customer name
    // or phone (kept private until the worker actually accepts).
    const bookingSchedule = splitScheduledFor(booking.scheduledFor);
    notifyBookingEvent({
      recipientId: worker._id,
      room: ROOMS.worker(worker._id.toString()),
      event: SOCKET_EVENTS.BOOKING_NEW,
      type: NOTIFICATION_TYPES.BOOKING_NEW,
      title: "New booking request",
      message: `New ${category} job request in ${city}`,
      data: {
        bookingId: booking._id,
        category: booking.category,
        city: booking.city,
        address: booking.address,
        scheduledDate: bookingSchedule.scheduledDate,
        scheduledTime: bookingSchedule.scheduledTime,
        // Quick jobs also carry the customer's note and the offer deadline, so
        // the worker can judge the job from the ring alert alone.
        ...(booking.quickJob
          ? { quickJob: true, quickJobExpiresAt: booking.quickJobExpiresAt, description: booking.description }
          : {}),
      },
    });

    // Admin oversight — same event, but only to admins whose managedCities
    // includes this booking's city (super_admin always). Fire-and-forget,
    // same as notifyBookingEvent above — never blocks/fails the response.
    notifyAdminsForCity({
      city: booking.city,
      event: SOCKET_EVENTS.BOOKING_NEW,
      type: NOTIFICATION_TYPES.BOOKING_NEW,
      title: "New booking created",
      message: `A new ${category} booking was created in ${city}`,
      data: { bookingId: booking._id, category: booking.category, city: booking.city },
    }).catch((error) => {
      logger.error("Admin notification delivery failed", { event: SOCKET_EVENTS.BOOKING_NEW, error: error.message });
    });

    res.status(201).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/my
 * User only. The customer's own booking history.
 */
export async function listMyBookings(req, res, next) {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate("worker", bookingWorkerSelect(req.user))
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/assigned
 * Worker only. Jobs assigned to the logged-in worker, optionally
 * filtered by status (?status=pending to see new requests).
 */
export async function listAssignedBookings(req, res, next) {
  try {
    const filter = { worker: req.user._id };
    if (req.query.status) filter.status = req.query.status;

    const bookings = await Booking.find(filter)
      .populate("user", "name phone")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings: bookings.map(bookingForWorker) });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings
 * Admin/super_admin only. Full oversight across every booking.
 */
export async function listAllBookings(req, res, next) {
  try {
    // Admins only see bookings inside their managedCities; super_admin sees all.
    const criteria = {};
    if (req.query.status) criteria.status = req.query.status;
    if (req.query.city) criteria.city = req.query.city;
    const filter = applyCityScope(req.user, "city", criteria);

    const bookings = await Booking.find(filter)
      .populate("user", "name phone")
      .populate("worker", bookingWorkerSelect(req.user))
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/:id
 * Booking details. Visibility depends on who's asking:
 *
 *   user         → only if it's their own booking
 *   worker       → only if it's assigned to them
 *   admin        → only if the booking's city is in their managedCities
 *   super_admin  → any booking
 *
 * A user/worker who isn't party to the booking gets 404 (not 403) so
 * they can't use this endpoint to probe which booking IDs exist.
 */
export async function getBookingById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid booking id" });
    }

    const booking = await Booking.findById(id)
      .populate("user", "name phone")
      .populate("worker", bookingWorkerSelect(req.user));

    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    const requester = req.user;

    if (requester.role === "user") {
      if (booking.user?._id?.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }
    } else if (requester.role === "worker") {
      if (booking.worker?._id?.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }
    } else if (requester.role === "admin") {
      // Phase 3: the list endpoint requires manage_bookings; the detail endpoint must too.
      if (!requester.hasPermission("manage_bookings")) {
        return res.status(403).json({
          success: false,
          message: "Missing required permission: 'manage_bookings'",
        });
      }
      if (!canManageCity(requester, booking.city)) {
        return res.status(403).json({ success: false, message: "This booking is outside your managed cities" });
      }
    }
    // super_admin: no restriction (hasPermission() is true for it)

    res.status(200).json({
      success: true,
      booking: requester.role === "worker" ? bookingForWorker(booking) : booking,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/bookings/:bookingId/matching-workers
 * PHASE 8 — Admin/super_admin only. Suggests suitable workers for a
 * specific booking (its category + city) so an admin can manually
 * assign one through the existing PATCH /bookings/:id/... acceptance
 * flow / worker reassignment, rather than eyeballing the full worker
 * list. Uses the exact same ranking as the customer-facing smart
 * match (services/workerMatching.service.js) — one ranking algorithm,
 * two entry points.
 *
 * Admin scope is enforced the same way as every other admin booking
 * endpoint: an admin whose managedCities doesn't include the booking's
 * city gets 403. Super_admin always allowed.
 */
export async function getBookingMatchingWorkers(req, res, next) {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: "Invalid booking id" });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    if (req.user.role === "admin" && !canManageCity(req.user, booking.city)) {
      return res.status(403).json({ success: false, message: "This booking is outside your managed cities" });
    }

    const limit = req.query.limit;
    const workers = await findMatchingWorkers({ category: booking.category, city: booking.city, limit });

    res.status(200).json({ success: true, bookingId: booking._id, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/stats
 * Admin/super_admin only. Booking counts by status, scoped to the
 * admin's managedCities (super_admin gets the platform-wide numbers).
 * Powers the dashboard summary cards.
 */
export async function getBookingStats(req, res, next) {
  try {
    const scopeFilter = cityScopeFilter(req.user, "city");

    const results = await Booking.aggregate([
      { $match: scopeFilter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    const byStatus = { pending: 0, accepted: 0, rejected: 0, in_progress: 0, completed: 0, cancelled: 0 };
    let total = 0;
    for (const row of results) {
      byStatus[row._id] = row.count;
      total += row.count;
    }

    res.status(200).json({ success: true, stats: { total, ...byStatus } });
  } catch (error) {
    next(error);
  }
}

/**
 * Shared helper — loads a booking and confirms the logged-in worker
 * is the one it's assigned to (admins/super_admins bypass this check).
 */
async function loadBookingForWorker(req, res) {
  const booking = await Booking.findById(req.params.id);
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  const isOwningWorker = booking.worker.toString() === req.user._id.toString();
  if (isOwningWorker) return booking;

  // Staff acting on a worker's behalf must hold the same permission and
  // city scope required everywhere else in the admin booking API
  // (routes/booking.routes.js "/" and "/stats", adminBooking.service.js)
  // — being an admin alone is not enough. super_admin is unrestricted.
  if (req.user.role === "super_admin") return booking;

  if (req.user.role === "admin") {
    const hasPermission =
      typeof req.user.hasPermission === "function" && req.user.hasPermission("manage_bookings");
    if (!hasPermission) {
      res.status(403).json({ success: false, message: "Missing required permission: 'manage_bookings'" });
      return null;
    }
    if (!canManageCity(req.user, booking.city)) {
      res.status(403).json({ success: false, message: "This booking is outside your managed cities" });
      return null;
    }
    return booking;
  }

  res.status(403).json({ success: false, message: "This booking is not assigned to you" });
  return null;
}

/**
 * PATCH /api/v1/bookings/:id/accept
 * Worker (or admin/super_admin) only. pending → accepted
 *
 * Re-checks the worker's current verificationStatus (not just at booking
 * creation time) — a worker who was approved when the booking was made
 * could since have been suspended/rejected, and must not be able to
 * accept jobs while in that state.
 */
export async function acceptBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: `Cannot accept a booking in '${booking.status}' state` });
    }

    if (isQuickJobOfferExpired(booking)) {
      return res.status(410).json({ success: false, message: "This quick job request has expired" });
    }

    if (req.user.role === "worker" && req.user.workerProfile?.verificationStatus !== "approved") {
      return res.status(403).json({
        success: false,
        message: "Your worker profile is not currently approved to accept jobs",
      });
    }

    // Atomic conditional update — the status check above is a
    // read-then-write race if two accept requests for the same booking
    // land at nearly the same time (e.g. a double-click, or an admin
    // and the assigned worker racing each other). Only the request that
    // actually flips pending -> accepted in the DB gets a non-null
    // result back; the loser falls through to the 400 below instead of
    // both succeeding and both firing a "booking accepted" notification.
    // The worker condition pins the write to the assignment this request
    // was authorized against: if an admin reassigned the booking after the
    // read above, this matches nothing and the stale worker is refused.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "pending", worker: booking.worker },
      { $set: { status: "accepted" } },
      { new: true }
    );

    if (!updated) {
      const conflict = await explainLostTransition(booking._id, booking.worker, "accept");
      return res.status(conflict.status).json({ success: false, message: conflict.message });
    }

    // Attribute to the assigned worker, even if an admin/super_admin
    // performed the accept on their behalf (authorize("worker", "admin")
    // above allows that) — the customer should see the worker's name,
    // not whichever staff account clicked accept.
    const worker =
      req.user.role === "worker" ? req.user : await User.findById(updated.worker).select("name");

    notifyBookingEvent({
      recipientId: updated.user,
      room: ROOMS.user(updated.user.toString()),
      event: SOCKET_EVENTS.BOOKING_ACCEPTED,
      type: NOTIFICATION_TYPES.BOOKING_ACCEPTED,
      title: "Booking accepted",
      message: `Your booking was accepted by ${worker?.name || "your worker"}`,
      data: {
        bookingId: updated._id,
        workerId: updated.worker,
        workerName: worker?.name,
        status: updated.status,
      },
    });

    res.status(200).json({ success: true, booking: updated });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/reject
 * Worker (or admin/super_admin) only. pending → rejected
 */
export async function rejectBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: `Cannot reject a booking in '${booking.status}' state` });
    }

    // Atomic conditional update — same race-protection rationale as
    // acceptBooking above.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "pending", worker: booking.worker },
      { $set: { status: "rejected", statusReason: cleanStatusReason(req.body.reason) } },
      { new: true }
    );

    if (!updated) {
      const conflict = await explainLostTransition(booking._id, booking.worker, "reject");
      return res.status(conflict.status).json({ success: false, message: conflict.message });
    }

    // No worker identity in this payload — the customer just needs to
    // know they'll need a different worker, not who declined them.
    notifyBookingEvent({
      recipientId: updated.user,
      room: ROOMS.user(updated.user.toString()),
      event: SOCKET_EVENTS.BOOKING_REJECTED,
      type: NOTIFICATION_TYPES.BOOKING_REJECTED,
      title: "Booking rejected",
      message: "Your booking request was declined",
      data: { bookingId: updated._id, status: updated.status },
    });

    res.status(200).json({ success: true, booking: updated });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/start
 * Worker (or admin/super_admin) only. accepted → in_progress
 */
export async function startBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "accepted") {
      return res.status(400).json({ success: false, message: `Cannot start a booking in '${booking.status}' state` });
    }

    if (req.user.role === "worker" && req.user.workerProfile?.verificationStatus !== "approved") {
      return res.status(403).json({
        success: false,
        message: "Your worker profile is not currently approved to work on jobs",
      });
    }

    // Atomic conditional update — same race-protection rationale as
    // acceptBooking above.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "accepted", worker: booking.worker },
      { $set: { status: "in_progress" } },
      { new: true }
    );

    if (!updated) {
      const conflict = await explainLostTransition(booking._id, booking.worker, "start");
      return res.status(conflict.status).json({ success: false, message: conflict.message });
    }

    notifyBookingEvent({
      recipientId: updated.user,
      room: ROOMS.user(updated.user.toString()),
      event: SOCKET_EVENTS.BOOKING_STARTED,
      type: NOTIFICATION_TYPES.BOOKING_STARTED,
      title: "Job started",
      message: "Your worker has started the job",
      data: { bookingId: updated._id, status: updated.status },
    });

    res.status(200).json({ success: true, booking: updated });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/complete
 * Worker (or admin/super_admin) only. in_progress → completed
 */
export async function completeBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "in_progress") {
      return res.status(400).json({ success: false, message: `Cannot complete a booking in '${booking.status}' state` });
    }

    // Atomic conditional update — same race-protection rationale as
    // acceptBooking above.
    // A final price is mandatory: payment can only be created for a
    // completed booking with a valid booking.price (payment.controller.js
    // createPayment). Accept it now, or fall back to a price already set
    // on the booking (e.g. by an admin) — never complete without one.
    const setFields = { status: "completed", completedAt: new Date() };
    if (req.body.price !== undefined && req.body.price !== null) {
      const parsed = parseBookingPrice(req.body.price);
      if (!parsed.ok) {
        return res.status(400).json({ success: false, message: parsed.message });
      }
      setFields.price = parsed.value;
    } else if (!(booking.price > 0)) {
      return res.status(400).json({
        success: false,
        message: "A final price is required to complete this job",
      });
    }

    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "in_progress", worker: booking.worker },
      { $set: setFields },
      { new: true }
    );

    if (!updated) {
      const conflict = await explainLostTransition(booking._id, booking.worker, "complete");
      return res.status(conflict.status).json({ success: false, message: conflict.message });
    }

    await User.findByIdAndUpdate(updated.worker, { $inc: { "workerProfile.completedJobs": 1 } });

    notifyBookingEvent({
      recipientId: updated.user,
      room: ROOMS.user(updated.user.toString()),
      event: SOCKET_EVENTS.BOOKING_COMPLETED,
      type: NOTIFICATION_TYPES.BOOKING_COMPLETED,
      title: "Job completed",
      message: "Your booking has been marked as completed",
      data: { bookingId: updated._id, status: updated.status },
    });

    res.status(200).json({ success: true, booking: updated });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/cancel
 * User only (the customer who created it). Only allowed before the
 * job is actually underway, so a worker can't get cancelled on mid-job.
 */
export async function cancelBooking(req, res, next) {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, user: req.user._id });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    if (!["pending", "accepted"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot cancel a booking in '${booking.status}' state` });
    }

    // Atomic conditional update — same race-protection rationale as
    // acceptBooking above.
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: ["pending", "accepted"] } },
      { $set: { status: "cancelled", statusReason: cleanStatusReason(req.body.reason) } },
      { new: true }
    );

    if (!updated) {
      const current = await Booking.findById(booking._id).select("status");
      return res.status(400).json({
        success: false,
        message: `Cannot cancel a booking in '${current?.status || "unknown"}' state`,
      });
    }

    notifyBookingEvent({
      recipientId: updated.worker,
      room: ROOMS.worker(updated.worker.toString()),
      event: SOCKET_EVENTS.BOOKING_CANCELLED,
      type: NOTIFICATION_TYPES.BOOKING_CANCELLED,
      title: "Booking cancelled",
      message: "A customer cancelled a booking assigned to you",
      data: { bookingId: updated._id, status: updated.status },
    });

    res.status(200).json({ success: true, booking: updated });
  } catch (error) {
    next(error);
  }
}
