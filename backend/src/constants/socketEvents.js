/**
 * ============================================================
 * SOCKET.IO EVENT NAMES
 * ============================================================
 *
 * Single source of truth for every real-time event name used across
 * the backend (controllers/services) and, by mirrored constant, the
 * frontend (src/constants/socketEvents.js). Keeping these centralized
 * means an event can never be emitted with one string and listened
 * for with a typo'd other.
 * ============================================================
 */
export const SOCKET_EVENTS = {
  BOOKING_NEW: "booking:new",
  BOOKING_ACCEPTED: "booking:accepted",
  BOOKING_REJECTED: "booking:rejected",
  BOOKING_STARTED: "booking:started",
  BOOKING_COMPLETED: "booking:completed",
  BOOKING_CANCELLED: "booking:cancelled",

  WORKER_VERIFICATION_REQUIRED: "worker:verification_required",
  WORKER_APPROVED: "worker:approved",
  WORKER_REJECTED: "worker:rejected",
  WORKER_SUSPENDED: "worker:suspended",

  // Phase 5A — payments. Reuses the exact same notification/socket
  // pipeline as everything above (services/notification.service.js) —
  // no separate real-time architecture for payments.
  PAYMENT_SUCCESS: "payment:success",
  PAYMENT_FAILED: "payment:failed",
  PAYMENT_CASH_COLLECTED: "payment:cash_collected",

  // Phase 5B-3 — cash commission settlement. Same notification/socket
  // pipeline as every other event above — no new real-time architecture.
  COMMISSION_SETTLED: "commission:settled",
  PAYOUT_COMPLETED: "payout:completed",

  // Phase 7 — reviews & ratings. Same pipeline again (services/notification.service.js).
  REVIEW_RECEIVED: "review:received",

  // Phase 9B — admin worker assignment/reassignment on a booking. Same
  // notification/socket pipeline as every event above — no new
  // real-time architecture. Distinct from BOOKING_NEW (customer-created
  // booking auto/self-matched) because these are triggered by an admin
  // acting on an *existing* booking, not booking creation.
  BOOKING_WORKER_ASSIGNED: "booking:worker_assigned", // -> newly assigned worker
  BOOKING_ASSIGNMENT_UPDATED: "booking:assignment_updated", // -> customer
  BOOKING_REASSIGNED: "booking:reassigned", // -> previous worker, only on reassignment

  // Phase 9C — complaint/dispute management. Same notification/socket
  // pipeline as every event above — no new real-time architecture.
  COMPLAINT_CREATED: "complaint:created", // -> eligible admins (manage_complaints, city in scope)
  COMPLAINT_ASSIGNED: "complaint:assigned", // -> assigned admin
  COMPLAINT_STATUS_UPDATED: "complaint:status_updated", // -> complaint owner (raisedBy)
  COMPLAINT_RESOLVED: "complaint:resolved", // -> customer + worker on the booking
};

/**
 * ============================================================
 * NOTIFICATION TYPES
 * ============================================================
 *
 * Persisted alongside every Notification document (see models/Notification.js).
 * Deliberately snake_case / underscore-separated so DB records read
 * consistently, even though the socket event carrying the same
 * notification uses the colon-separated form above.
 * ============================================================
 */
export const NOTIFICATION_TYPES = {
  BOOKING_NEW: "booking_new",
  BOOKING_ACCEPTED: "booking_accepted",
  BOOKING_REJECTED: "booking_rejected",
  BOOKING_STARTED: "booking_started",
  BOOKING_COMPLETED: "booking_completed",
  BOOKING_CANCELLED: "booking_cancelled",

  WORKER_VERIFICATION_REQUIRED: "worker_verification_required",
  WORKER_APPROVED: "worker_approved",
  WORKER_REJECTED: "worker_rejected",
  WORKER_SUSPENDED: "worker_suspended",

  PAYMENT_SUCCESS: "payment_success",
  PAYMENT_FAILED: "payment_failed",
  PAYMENT_CASH_COLLECTED: "payment_cash_collected",

  COMMISSION_SETTLED: "commission_settled",
  PAYOUT_COMPLETED: "payout_completed",

  REVIEW_RECEIVED: "review_received",

  BOOKING_WORKER_ASSIGNED: "booking_worker_assigned",
  BOOKING_ASSIGNMENT_UPDATED: "booking_assignment_updated",
  BOOKING_REASSIGNED: "booking_reassigned",

  COMPLAINT_CREATED: "complaint_created",
  COMPLAINT_ASSIGNED: "complaint_assigned",
  COMPLAINT_STATUS_UPDATED: "complaint_status_updated",
  COMPLAINT_RESOLVED: "complaint_resolved",
};

export const NOTIFICATION_TYPE_VALUES = Object.values(NOTIFICATION_TYPES);

/**
 * Socket rooms are derived, not stored — kept here so every caller
 * builds the exact same room name.
 */
export const ROOMS = {
  user: (userId) => `user:${userId}`,
  worker: (workerId) => `worker:${workerId}`,
  city: (city) => `city:${city}`,
  ADMIN: "admin",
  SUPER_ADMIN: "super_admin",
};
