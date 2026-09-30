/**
 * Mirrors backend/src/constants/socketEvents.js. Kept in sync manually
 * (frontend and backend don't share code in this project) — if a new
 * event is added on the backend, add it here too.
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

  // Phase 5A — payments
  PAYMENT_SUCCESS: "payment:success",
  PAYMENT_FAILED: "payment:failed",
  PAYMENT_CASH_COLLECTED: "payment:cash_collected",

  // Phase 5B-3 — cash commission settlement
  COMMISSION_SETTLED: "commission:settled",
  PAYOUT_COMPLETED: "payout:completed",

  // Phase 7 — reviews & ratings
  REVIEW_RECEIVED: "review:received",

  // Phase 9B — admin worker assignment/reassignment
  BOOKING_WORKER_ASSIGNED: "booking:worker_assigned",
  BOOKING_ASSIGNMENT_UPDATED: "booking:assignment_updated",
  BOOKING_REASSIGNED: "booking:reassigned",

  // Phase 9C — complaint/dispute management
  COMPLAINT_CREATED: "complaint:created",
  COMPLAINT_ASSIGNED: "complaint:assigned",
  COMPLAINT_STATUS_UPDATED: "complaint:status_updated",
  COMPLAINT_RESOLVED: "complaint:resolved",
};

/** Every event that represents a notification worth showing in the bell/toast UI. */
export const ALL_NOTIFICATION_EVENTS = Object.values(SOCKET_EVENTS);
