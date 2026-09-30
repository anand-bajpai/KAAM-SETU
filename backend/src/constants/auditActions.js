/**
 * ============================================================
 * AUDIT LOG ACTION CONSTANTS — PHASE 10C-1
 * ============================================================
 *
 * Single source of truth for every audit action string used across
 * the backend (controllers/services/middleware) — same rationale as
 * constants/socketEvents.js (SOCKET_EVENTS/NOTIFICATION_TYPES): an
 * audit action can never be written with one string and queried for
 * (Part 2's filters) with a typo'd other.
 *
 * NOT every action below is currently wired to a live code path.
 * Several correspond to admin-management features that don't exist
 * yet in this codebase (see the "NOT YET WIRED" notes on the ADMIN /
 * USER groups below and the Phase 10C-1 final report). They are
 * still defined here — per spec section 3 — so:
 *   (a) Part 2's filter UI can list every possible action up front,
 *   (b) a future phase that adds the missing endpoint only has to
 *       import the existing constant and call the existing audit
 *       service, never invent a new action string.
 * ============================================================
 */

export const AUDIT_ACTIONS = Object.freeze({
  // ----------------------------------------------------------
  // AUTH
  // ----------------------------------------------------------
  LOGIN_SUCCESS: "LOGIN_SUCCESS",
  LOGIN_FAILED: "LOGIN_FAILED",
  LOGOUT: "LOGOUT", // wired for POST /auth/logout-all (sign out everywhere).
  EMAIL_VERIFIED: "EMAIL_VERIFIED",
  PASSWORD_CHANGED: "PASSWORD_CHANGED",
  PASSWORD_RESET: "PASSWORD_RESET",
  PASSWORD_RESET_REQUESTED: "PASSWORD_RESET_REQUESTED",

  // ----------------------------------------------------------
  // USER
  // ----------------------------------------------------------
  USER_CREATED: "USER_CREATED",
  USER_UPDATED: "USER_UPDATED", // NOT YET WIRED — no admin "update a user" endpoint exists yet.
  USER_DEACTIVATED: "USER_DEACTIVATED", // NOT YET WIRED — no activate/deactivate endpoint exists yet.
  USER_REACTIVATED: "USER_REACTIVATED", // NOT YET WIRED — see above.

  // ----------------------------------------------------------
  // ADMIN
  // ----------------------------------------------------------
  ADMIN_CREATED: "ADMIN_CREATED",
  ADMIN_DEACTIVATED: "ADMIN_DEACTIVATED", // NOT YET WIRED — see USER_DEACTIVATED above.
  ADMIN_PERMISSION_CHANGED: "ADMIN_PERMISSION_CHANGED", // NOT YET WIRED — no permission-edit endpoint exists yet.
  ADMIN_SCOPE_CHANGED: "ADMIN_SCOPE_CHANGED", // NOT YET WIRED — no managedCities-edit endpoint exists yet.

  // ----------------------------------------------------------
  // WORKER
  // ----------------------------------------------------------
  WORKER_CREATED: "WORKER_CREATED",
  WORKER_UPDATED: "WORKER_UPDATED", // NOT YET WIRED — worker self-edits their own profile (PATCH /workers/me); that is not an admin/audit-worthy action in this phase.
  WORKER_APPROVED: "WORKER_APPROVED",
  WORKER_REJECTED: "WORKER_REJECTED",
  WORKER_SUSPENDED: "WORKER_SUSPENDED",
  WORKER_REACTIVATED: "WORKER_REACTIVATED",

  // ----------------------------------------------------------
  // SERVICE
  // ----------------------------------------------------------
  SERVICE_CREATED: "SERVICE_CREATED",
  SERVICE_UPDATED: "SERVICE_UPDATED",
  SERVICE_DELETED: "SERVICE_DELETED", // NOT YET WIRED — this codebase only supports soft activate/deactivate, never a hard delete.
  SERVICE_ACTIVATED: "SERVICE_ACTIVATED",
  SERVICE_DEACTIVATED: "SERVICE_DEACTIVATED",

  // ----------------------------------------------------------
  // CATEGORY
  // ----------------------------------------------------------
  CATEGORY_CREATED: "CATEGORY_CREATED",
  CATEGORY_UPDATED: "CATEGORY_UPDATED", // also covers activate/deactivate — see Category model, no hard delete/dedicated status action exists.
  CATEGORY_DELETED: "CATEGORY_DELETED", // NOT YET WIRED — soft activate/deactivate only, same as SERVICE_DELETED above.

  // ----------------------------------------------------------
  // BOOKING
  // ----------------------------------------------------------
  BOOKING_CREATED: "BOOKING_CREATED",
  BOOKING_ASSIGNED: "BOOKING_ASSIGNED",
  BOOKING_REASSIGNED: "BOOKING_REASSIGNED",
  BOOKING_CANCELLED: "BOOKING_CANCELLED",
  BOOKING_COMPLETED: "BOOKING_COMPLETED",

  // ----------------------------------------------------------
  // PAYMENT
  // ----------------------------------------------------------
  // PHASE 10E-2: PAYMENT_CREATED/PAYMENT_VERIFIED/PAYMENT_FAILED/
  // CASH_PAYMENT_CONFIRMED are wired in payment.controller.js.
  // PAYMENT_REFUNDED is defined for schema/filter completeness (see
  // the PAYMENT_STATUSES "refunded" state in models/Payment.js) but
  // NOT YET WIRED — no endpoint in this codebase ever sets a payment
  // to "refunded" yet, so there is no call site for it.
  PAYMENT_CREATED: "PAYMENT_CREATED",
  PAYMENT_VERIFIED: "PAYMENT_VERIFIED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED", // NOT YET WIRED — no refund endpoint exists yet.
  CASH_PAYMENT_CONFIRMED: "CASH_PAYMENT_CONFIRMED",

  // ----------------------------------------------------------
  // COMMISSION
  // ----------------------------------------------------------
  COMMISSION_CREATED: "COMMISSION_CREATED",
  COMMISSION_UPDATED: "COMMISSION_UPDATED", // NOT YET WIRED — commission.service.js is strictly one-time/idempotent per payment; it is never recalculated after creation.
  SETTLEMENT_CREATED: "SETTLEMENT_CREATED", // NOT YET WIRED — settlement.service.js creates a settlement already in its terminal "completed" state (see SETTLEMENT_COMPLETED); reserved for a future pending→completed settlement workflow.
  SETTLEMENT_COMPLETED: "SETTLEMENT_COMPLETED",
  PAYOUT_CREATED: "PAYOUT_CREATED",
  PAYOUT_COMPLETED: "PAYOUT_COMPLETED",
  PAYOUT_CANCELLED: "PAYOUT_CANCELLED",

  // ----------------------------------------------------------
  // COMPLAINT
  // ----------------------------------------------------------
  COMPLAINT_CREATED: "COMPLAINT_CREATED",
  COMPLAINT_ASSIGNED: "COMPLAINT_ASSIGNED",
  COMPLAINT_RESOLVED: "COMPLAINT_RESOLVED",
  COMPLAINT_CLOSED: "COMPLAINT_CLOSED",

  // ----------------------------------------------------------
  // SECURITY
  // ----------------------------------------------------------
  UNAUTHORIZED_ACCESS_ATTEMPT: "UNAUTHORIZED_ACCESS_ATTEMPT",
  ROLE_CHANGED: "ROLE_CHANGED", // NOT YET WIRED — no endpoint changes User.role after creation yet.
});

export const AUDIT_ACTION_VALUES = Object.freeze(Object.values(AUDIT_ACTIONS));

/**
 * Resource type strings — kept as plain, free-text-but-consistent
 * labels (matching AuditLog.resourceType, a plain String field, not
 * an enum — see models/AuditLog.js for why) rather than a hard enum,
 * so a future resource type never requires a schema migration.
 */
export const AUDIT_RESOURCE_TYPES = Object.freeze({
  USER: "User",
  BOOKING: "Booking",
  PAYMENT: "Payment",
  COMMISSION_SETTLEMENT: "CommissionSettlement",
  WORKER_PAYOUT: "WorkerPayout",
  COMPLAINT: "Complaint",
  SERVICE: "Service",
  CATEGORY: "Category",
  AUTH: "Auth",
  SYSTEM: "System",
});

export default { AUDIT_ACTIONS, AUDIT_ACTION_VALUES, AUDIT_RESOURCE_TYPES };
