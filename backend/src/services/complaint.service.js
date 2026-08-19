import mongoose from "mongoose";
import Complaint, {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
} from "../models/Complaint.js";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import { canManageCity, cityScopeFilter } from "../utils/scope.js";
import { sendNotification } from "./notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * COMPLAINT SERVICE — PHASE 9C
 * ============================================================
 *
 * All complaint/dispute business logic lives here —
 * controllers/complaint.controller.js and
 * controllers/adminComplaint.controller.js stay thin HTTP-shaped
 * wrappers around these functions, same split as every other phase
 * (services/adminBooking.service.js, services/review.service.js, ...).
 *
 * Deliberately reuses, rather than reimplements:
 *   - Booking as the single source of truth for who the customer/
 *     worker on a complaint are (never trusted from the client)
 *   - Payment as the single source of truth for payment/commission
 *     state — this file only ever READS Payment, never writes it
 *   - utils/scope.js for admin city scoping
 *   - services/notification.service.js + Socket.IO for real-time events
 *   - the existing "manage_complaints" admin permission (models/User.js)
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

const OPEN_STATUSES = ["open", "in_review", "waiting_for_user", "waiting_for_worker"];

// Bookings in one of these states are done — raising a fresh complaint
// against them is still allowed (a customer may only realize there was
// a problem after the job wrapped up), the lifecycle restriction below
// only applies to the COMPLAINT's own status machine, not to whether a
// complaint may be opened.
const TERMINAL_BOOKING_STATUSES = []; // intentionally empty — see note above.
void TERMINAL_BOOKING_STATUSES;

/**
 * Status transitions reachable through PATCH .../status. "resolved" is
 * deliberately NOT reachable from here — resolving requires a
 * resolution note, so it only happens through the dedicated
 * PATCH .../resolve action (resolveComplaint below), which also stamps
 * resolvedAt. This keeps "resolution text + resolvedAt + status" as one
 * atomic write instead of two separate admin actions that could race
 * or be forgotten (spec sections 16-17).
 *
 * waiting_for_user / waiting_for_worker both fold back to in_review —
 * once the customer or worker has supplied whatever was requested, an
 * admin moves the ticket back into active review. There is no direct
 * waiting_for_user <-> waiting_for_worker transition; that would mean
 * skipping an admin re-review of what came in.
 */
const STATUS_TRANSITIONS = {
  open: ["in_review"],
  in_review: ["waiting_for_user", "waiting_for_worker"],
  waiting_for_user: ["in_review"],
  waiting_for_worker: ["in_review"],
  resolved: ["closed"],
  closed: [],
};

// Which statuses a complaint must be in for PATCH .../resolve to apply.
const RESOLVABLE_STATUSES = ["in_review", "waiting_for_user", "waiting_for_worker"];

function clampPage(page) {
  return Math.max(1, parseInt(page, 10) || 1);
}

function clampLimit(limit) {
  return Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit, 10) || DEFAULT_PAGE_SIZE));
}

function isValidId(id) {
  return typeof id === "string" && mongoose.isValidObjectId(id);
}

function idsEqual(a, b) {
  if (!a || !b) return false;
  return String(a?._id || a) === String(b?._id || b);
}

/**
 * Confirms the acting admin/super_admin may operate on a complaint tied
 * to `city`. super_admin always passes (see canManageCity). A user/
 * worker never reaches this — route-level `authorize("admin")` (which
 * also lets super_admin through) already blocks them before any
 * controller/service code runs.
 */
function assertCityInScope(actingUser, city) {
  if (actingUser.role === "super_admin") return;
  if (!canManageCity(actingUser, city)) {
    throw new ServiceError(403, "This complaint is outside your managed cities");
  }
}

// ============================================================
// 1. CREATE COMPLAINT — POST /complaints (customer or worker)
// ============================================================

function validateCreateInput({ bookingId, subject, description, category }) {
  if (!isValidId(bookingId)) {
    throw new ServiceError(400, "A valid bookingId is required");
  }
  if (!subject || !String(subject).trim()) {
    throw new ServiceError(400, "subject is required");
  }
  if (String(subject).trim().length < 3 || String(subject).trim().length > 150) {
    throw new ServiceError(400, "subject must be between 3 and 150 characters");
  }
  if (!description || !String(description).trim()) {
    throw new ServiceError(400, "description is required");
  }
  if (String(description).trim().length < 10 || String(description).trim().length > 2000) {
    throw new ServiceError(400, "description must be between 10 and 2000 characters");
  }
  if (!category || !COMPLAINT_CATEGORIES.includes(category)) {
    throw new ServiceError(400, `category must be one of: ${COMPLAINT_CATEGORIES.join(", ")}`);
  }
}

/**
 * POST /complaints
 *
 * Body: { bookingId, subject, description, category }.
 *
 * `user`/`worker` are ALWAYS derived from the booking, never trusted
 * from the request body (spec section 6). The acting user must be
 * either the booking's customer or its assigned worker (spec sections
 * 7-8) — anyone else gets a 403, and a nonexistent booking is a 404 so
 * a customer can't probe for the existence of another customer's
 * booking id.
 */
export async function createComplaint(actingUser, input) {
  validateCreateInput(input);

  const booking = await Booking.findById(input.bookingId);
  if (!booking) {
    throw new ServiceError(404, "Booking not found");
  }

  const isOwningCustomer = actingUser.role === "user" && idsEqual(booking.user, actingUser._id);
  const isAssignedWorker = actingUser.role === "worker" && idsEqual(booking.worker, actingUser._id);

  if (!isOwningCustomer && !isAssignedWorker) {
    throw new ServiceError(403, "You can only raise a complaint for your own booking");
  }

  const subject = String(input.subject).trim();
  const description = String(input.description).trim();
  const category = input.category;

  // Duplicate-open-complaint guard (spec section 9): the SAME actor
  // filing a second complaint for the SAME booking + category while an
  // earlier one is still open/in_review is almost certainly a
  // duplicate/accidental resubmit. Scoped to `raisedBy` (not just
  // `user`) so a legitimate, independent complaint from the worker
  // about the same booking/category is never blocked by the customer's
  // open complaint, and vice versa.
  const existingOpen = await Complaint.findOne({
    booking: booking._id,
    category,
    raisedBy: actingUser._id,
    status: { $in: OPEN_STATUSES },
  });
  if (existingOpen) {
    throw new ServiceError(
      409,
      `You already have an open ${category} complaint for this booking (status: ${existingOpen.status})`
    );
  }

  const complaint = await Complaint.create({
    user: booking.user,
    worker: booking.worker,
    booking: booking._id,
    raisedBy: actingUser._id,
    raisedByRole: actingUser.role,
    city: booking.city,
    subject,
    description,
    category,
  });

  await notifyComplaintCreated(complaint, booking);

  return complaint;
}

async function notifyComplaintCreated(complaint, booking) {
  // Every admin with "manage_complaints" whose managedCities includes
  // this booking's city, plus every super_admin — re-read from the DB
  // at send time (not stale socket-room membership), same pattern as
  // notification.service.js#notifyAdminsForCity.
  const eligibleAdmins = await User.find({
    isActive: true,
    $or: [
      { role: "super_admin" },
      {
        role: "admin",
        "adminProfile.managedCities": complaint.city,
        "adminProfile.permissions": "manage_complaints",
      },
    ],
  }).select("_id");

  const notifications = eligibleAdmins.map((admin) =>
    sendNotification({
      recipientId: admin._id,
      room: ROOMS.user(admin._id.toString()),
      event: SOCKET_EVENTS.COMPLAINT_CREATED,
      type: NOTIFICATION_TYPES.COMPLAINT_CREATED,
      title: "New complaint filed",
      message: `A new ${complaint.category} complaint was filed (${complaint.city}).`,
      data: { complaintId: complaint._id, bookingId: booking._id, category: complaint.category, city: complaint.city },
    })
  );

  await Promise.all(
    notifications.map((p) =>
      p.catch((error) => {
        logger.error("Notification delivery failed", { event: SOCKET_EVENTS.COMPLAINT_CREATED, error: error.message });
      })
    )
  );
}

// ============================================================
// 2. MY COMPLAINTS — GET /complaints/me
// ============================================================

/**
 * GET /complaints/me
 *
 * Customer sees complaints where they are the booking's customer
 * (`user`); worker sees complaints where they are the booking's
 * worker (`worker`) — this deliberately includes complaints the
 * OTHER party filed about the same booking, since a worker is
 * entitled to know a customer complained about them (and vice versa),
 * matching spec section 11's "Worker: complaints related to them
 * only". Never trusts a userId/workerId from the query string.
 */
export async function getMyComplaints(actingUser, query = {}) {
  const page = clampPage(query.page);
  const limit = clampLimit(query.limit);

  const filter = actingUser.role === "worker" ? { worker: actingUser._id } : { user: actingUser._id };

  if (query.status) {
    if (!COMPLAINT_STATUSES.includes(query.status)) {
      throw new ServiceError(400, `status must be one of: ${COMPLAINT_STATUSES.join(", ")}`);
    }
    filter.status = query.status;
  }

  const [complaints, total] = await Promise.all([
    Complaint.find(filter)
      .populate("user", "name phone")
      .populate("worker", "name phone")
      .populate("assignedTo", "name")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  return {
    complaints,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

// ============================================================
// 3. COMPLAINT DETAILS — GET /complaints/:complaintId (and admin variant)
// ============================================================

async function loadComplaintOrThrow(complaintId) {
  if (!isValidId(complaintId)) {
    throw new ServiceError(400, "Invalid complaint id");
  }
  const complaint = await Complaint.findById(complaintId)
    .populate("user", "name phone email")
    .populate("worker", "name phone workerProfile.city")
    .populate("assignedTo", "name email")
    .populate({
      path: "booking",
      select: "category city status scheduledFor price paymentMethod paymentStatus paymentId totalAmount user worker",
    });
  if (!complaint) {
    throw new ServiceError(404, "Complaint not found");
  }
  return complaint;
}

/**
 * Builds the read-only payment-dispute snapshot (spec sections 21-22):
 * payment id, booking id, amount, method, status, transaction/reference
 * id where available. Never returns anything that would let a caller
 * infer how to mutate payment/commission state — this is display data
 * only, sourced entirely from the existing Payment collection.
 */
async function buildPaymentSnapshot(booking) {
  if (!booking?.paymentId) return null;
  const payment = await Payment.findById(booking.paymentId).select(
    "amount paymentMethod paymentStatus transactionId gatewayOrderId paidAt"
  );
  if (!payment) return null;

  return {
    paymentId: payment._id,
    bookingId: booking._id,
    amount: payment.amount,
    paymentMethod: payment.paymentMethod,
    paymentStatus: payment.paymentStatus,
    transactionId: payment.transactionId || payment.gatewayOrderId || null,
    paidAt: payment.paidAt || null,
  };
}

/**
 * Enriches a loaded complaint with category-specific read-only context
 * (spec sections 21-26). Every lookup here is a read against an
 * existing collection — nothing is written, and nothing lets the
 * complaint API reach into payment/commission/service-management state.
 */
async function attachContext(complaint) {
  const plain = complaint.toObject();

  if (complaint.category === "payment" || complaint.category === "booking") {
    plain.paymentInfo = await buildPaymentSnapshot(complaint.booking);
  }

  if (complaint.category === "worker") {
    const review = await Review.findOne({ booking: complaint.booking?._id }).select("rating comment isVisible");
    plain.relatedReview = review || null;
  }

  return plain;
}

/**
 * GET /complaints/:complaintId — access rules per spec section 11:
 *   customer: own complaints only (complaint.user)
 *   worker:   complaints related to them only (complaint.worker)
 *   admin:    within managedCities scope
 *   super_admin: always
 */
export async function getComplaintForActor(actingUser, complaintId) {
  const complaint = await loadComplaintOrThrow(complaintId);

  if (actingUser.role === "user") {
    if (!idsEqual(complaint.user, actingUser._id)) {
      throw new ServiceError(404, "Complaint not found");
    }
  } else if (actingUser.role === "worker") {
    if (!idsEqual(complaint.worker, actingUser._id)) {
      throw new ServiceError(404, "Complaint not found");
    }
  } else {
    // admin / super_admin
    assertCityInScope(actingUser, complaint.city);
  }

  return attachContext(complaint);
}

// ============================================================
// 4. ADMIN COMPLAINT LIST — GET /admin/complaints
// ============================================================

function buildAdminWhitelistedFilter(query) {
  const filter = {};
  if (query.status) {
    if (!COMPLAINT_STATUSES.includes(query.status)) {
      throw new ServiceError(400, `status must be one of: ${COMPLAINT_STATUSES.join(", ")}`);
    }
    filter.status = query.status;
  }
  if (query.priority) {
    if (!COMPLAINT_PRIORITIES.includes(query.priority)) {
      throw new ServiceError(400, `priority must be one of: ${COMPLAINT_PRIORITIES.join(", ")}`);
    }
    filter.priority = query.priority;
  }
  if (query.category) {
    if (!COMPLAINT_CATEGORIES.includes(query.category)) {
      throw new ServiceError(400, `category must be one of: ${COMPLAINT_CATEGORIES.join(", ")}`);
    }
    filter.category = query.category;
  }
  if (query.assignedTo) {
    if (!isValidId(query.assignedTo)) {
      throw new ServiceError(400, "Invalid assignedTo id");
    }
    filter.assignedTo = query.assignedTo;
  }
  // `city` is only ever accepted here to further NARROW an admin's own
  // scope — it is combined with, never substituted for, the
  // server-computed cityScopeFilter below, so an admin can't widen
  // their reach by passing someone else's city.
  if (query.city) filter.city = query.city;

  if (query.date) {
    const day = new Date(query.date);
    if (!Number.isNaN(day.getTime())) {
      const start = new Date(day.setHours(0, 0, 0, 0));
      const end = new Date(day.setHours(23, 59, 59, 999));
      filter.createdAt = { $gte: start, $lte: end };
    }
  }

  return filter;
}

/**
 * GET /admin/complaints — paginated, filterable. Admin scope
 * (managedCities) is always applied server-side, never trusted from
 * the query string (spec sections 12-13).
 */
export async function getAdminComplaints(actingUser, query = {}) {
  const page = clampPage(query.page);
  const limit = clampLimit(query.limit);

  const scopeFilter = cityScopeFilter(actingUser, "city");
  const whitelisted = buildAdminWhitelistedFilter(query);

  // If the admin passed a city outside their own scope, intersect to
  // nothing rather than silently ignoring their filter or (worse)
  // widening the scope filter.
  const filter = { ...scopeFilter, ...whitelisted };
  if (whitelisted.city && scopeFilter.city && !scopeFilter.city.$in?.includes(whitelisted.city)) {
    filter.city = { $in: [] };
  }

  const [complaints, total] = await Promise.all([
    Complaint.find(filter)
      .populate("user", "name phone")
      .populate("worker", "name phone")
      .populate("assignedTo", "name")
      .populate("booking", "category city status")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  return {
    complaints,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 0 },
  };
}

export async function getAdminComplaintById(actingUser, complaintId) {
  const complaint = await loadComplaintOrThrow(complaintId);
  assertCityInScope(actingUser, complaint.city);
  return attachContext(complaint);
}

// ============================================================
// 5. ASSIGNMENT — PATCH /admin/complaints/:complaintId/assign
// ============================================================

/**
 * Every field this validates is re-derived from the database — never
 * trusted from the request body (spec section 15).
 */
async function loadAndValidateAssignee(adminId, complaintCity) {
  if (!isValidId(adminId)) {
    throw new ServiceError(400, "Invalid adminId");
  }
  const candidate = await User.findOne({ _id: adminId, role: { $in: ["admin", "super_admin"] } });
  if (!candidate) {
    throw new ServiceError(404, "Admin not found");
  }
  if (!candidate.isActive) {
    throw new ServiceError(400, "This admin is not currently active");
  }
  if (candidate.role === "admin") {
    if (!candidate.hasPermission("manage_complaints")) {
      throw new ServiceError(400, "This admin does not have the manage_complaints permission");
    }
    if (!canManageCity(candidate, complaintCity)) {
      throw new ServiceError(400, "This admin does not manage the complaint's city");
    }
  }
  return candidate;
}

export async function assignComplaint(actingUser, complaintId, adminId) {
  const complaint = await loadComplaintOrThrow(complaintId);
  assertCityInScope(actingUser, complaint.city);

  if (complaint.status === "closed") {
    throw new ServiceError(409, "Cannot assign a closed complaint");
  }

  const assignee = await loadAndValidateAssignee(adminId, complaint.city);

  complaint.assignedTo = assignee._id;
  await complaint.save();

  sendNotification({
    recipientId: assignee._id,
    room: ROOMS.user(assignee._id.toString()),
    event: SOCKET_EVENTS.COMPLAINT_ASSIGNED,
    type: NOTIFICATION_TYPES.COMPLAINT_ASSIGNED,
    title: "Complaint assigned to you",
    message: `A ${complaint.category} complaint has been assigned to you.`,
    data: { complaintId: complaint._id, category: complaint.category, priority: complaint.priority },
  }).catch((error) => {
    logger.error("Notification delivery failed", { event: SOCKET_EVENTS.COMPLAINT_ASSIGNED, error: error.message });
  });

  return complaint;
}

// ============================================================
// 6. STATUS UPDATE — PATCH /admin/complaints/:complaintId/status
// ============================================================

function notifyComplaintOwner(complaint, { title, message, event, type }) {
  sendNotification({
    recipientId: complaint.raisedBy,
    room: ROOMS.user(complaint.raisedBy.toString()),
    event,
    type,
    title,
    message,
    data: { complaintId: complaint._id, status: complaint.status },
  }).catch((error) => {
    logger.error("Notification delivery failed", { event, error: error.message });
  });
}

export async function updateComplaintStatus(actingUser, complaintId, nextStatus) {
  if (!nextStatus || !COMPLAINT_STATUSES.includes(nextStatus)) {
    throw new ServiceError(400, `status must be one of: ${COMPLAINT_STATUSES.join(", ")}`);
  }

  const complaint = await loadComplaintOrThrow(complaintId);
  assertCityInScope(actingUser, complaint.city);

  const allowed = STATUS_TRANSITIONS[complaint.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ServiceError(
      409,
      `Cannot move a complaint from '${complaint.status}' to '${nextStatus}'. Allowed: ${
        allowed.length ? allowed.join(", ") : "none"
      }`
    );
  }

  complaint.status = nextStatus;
  if (nextStatus === "closed") {
    complaint.closedAt = new Date();
  }
  await complaint.save();

  notifyComplaintOwner(complaint, {
    title: "Complaint status updated",
    message: `Your complaint is now '${nextStatus.replace(/_/g, " ")}'.`,
    event: SOCKET_EVENTS.COMPLAINT_STATUS_UPDATED,
    type: NOTIFICATION_TYPES.COMPLAINT_STATUS_UPDATED,
  });

  return complaint;
}

// ============================================================
// 7. PRIORITY UPDATE — PATCH /admin/complaints/:complaintId/priority
// ============================================================

export async function updateComplaintPriority(actingUser, complaintId, priority) {
  if (!priority || !COMPLAINT_PRIORITIES.includes(priority)) {
    throw new ServiceError(400, `priority must be one of: ${COMPLAINT_PRIORITIES.join(", ")}`);
  }

  const complaint = await loadComplaintOrThrow(complaintId);
  assertCityInScope(actingUser, complaint.city);

  if (complaint.status === "closed") {
    throw new ServiceError(409, "Cannot change priority on a closed complaint");
  }

  complaint.priority = priority;
  await complaint.save();

  return complaint;
}

// ============================================================
// 8. RESOLVE — PATCH /admin/complaints/:complaintId/resolve
// ============================================================

export async function resolveComplaint(actingUser, complaintId, resolution) {
  if (!resolution || !String(resolution).trim()) {
    throw new ServiceError(400, "resolution is required");
  }
  if (String(resolution).trim().length > 2000) {
    throw new ServiceError(400, "resolution cannot exceed 2000 characters");
  }

  const complaint = await loadComplaintOrThrow(complaintId);
  assertCityInScope(actingUser, complaint.city);

  if (!RESOLVABLE_STATUSES.includes(complaint.status)) {
    throw new ServiceError(
      409,
      `A complaint in '${complaint.status}' state cannot be resolved directly. Move it to '${RESOLVABLE_STATUSES.join(
        "' / '"
      )}' first.`
    );
  }

  // resolvedAt is ALWAYS server-set, never accepted from the client
  // (spec section 17) — this is the only place it is ever written.
  complaint.resolution = String(resolution).trim();
  complaint.status = "resolved";
  complaint.resolvedAt = new Date();
  await complaint.save();

  const customerId = complaint.user?._id || complaint.user;
  const workerId = complaint.worker?._id || complaint.worker;

  const notifications = [
    sendNotification({
      recipientId: customerId,
      room: ROOMS.user(customerId.toString()),
      event: SOCKET_EVENTS.COMPLAINT_RESOLVED,
      type: NOTIFICATION_TYPES.COMPLAINT_RESOLVED,
      title: "Complaint resolved",
      message: "Your complaint has been resolved.",
      data: { complaintId: complaint._id, resolution: complaint.resolution },
    }),
    sendNotification({
      recipientId: workerId,
      room: ROOMS.worker(workerId.toString()),
      event: SOCKET_EVENTS.COMPLAINT_RESOLVED,
      type: NOTIFICATION_TYPES.COMPLAINT_RESOLVED,
      title: "Complaint resolved",
      message: "A complaint related to your booking has been resolved.",
      data: { complaintId: complaint._id },
    }),
  ];

  await Promise.all(
    notifications.map((p) =>
      p.catch((error) => {
        logger.error("Notification delivery failed", { event: SOCKET_EVENTS.COMPLAINT_RESOLVED, error: error.message });
      })
    )
  );

  return complaint;
}

// ============================================================
// EXPORTED PURE HELPERS (unit-testable without a DB)
// ============================================================
export const _internal = {
  clampPage,
  clampLimit,
  isValidId,
  idsEqual,
  STATUS_TRANSITIONS,
  RESOLVABLE_STATUSES,
  OPEN_STATUSES,
};

export default {
  ServiceError,
  createComplaint,
  getMyComplaints,
  getComplaintForActor,
  getAdminComplaints,
  getAdminComplaintById,
  assignComplaint,
  updateComplaintStatus,
  updateComplaintPriority,
  resolveComplaint,
};
