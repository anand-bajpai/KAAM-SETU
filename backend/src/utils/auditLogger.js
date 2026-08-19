import { createAuditLog } from "../services/auditLog.service.js";
import logger from "./logger.js";

/**
 * ============================================================
 * AUDIT LOGGER — PHASE 10C-1
 * ============================================================
 *
 * Thin, request-aware wrapper around
 * services/auditLog.service.js#createAuditLog. This is the function
 * every controller/service/middleware in this codebase should call —
 * NOT createAuditLog directly — because this is where actor/
 * actorRole/ipAddress/userAgent are derived, and it is the one place
 * that guarantees they NEVER come from req.body (spec section 5:
 * "Never accept actor ID or actor role from req.body").
 *
 * FAILURE BEHAVIOR (spec section 28): a logging failure must never
 * break the business operation it's attached to, but it must also
 * never be silently swallowed with no trace. Both wrappers below
 * catch any error from createAuditLog() and report it through the
 * centralized application logger (src/utils/logger.js) — a failure to
 * WRITE an audit record is itself a technical/system event (spec
 * section 11's own example category), distinct from the audit record
 * it failed to write, so it belongs in the application log, not a
 * second AuditLog entry that would just risk failing the same way.
 * ============================================================
 */

/**
 * ------------------------------------------------------------
 * logAuditAction
 * ------------------------------------------------------------
 * The general-purpose helper. Call this from any authenticated
 * request handler (or middleware) that just performed — or attempted
 * — a meaningful, state-changing action.
 *
 * Actor/actorRole normally come from `req.user` (populated by the
 * `protect` middleware). A small number of PUBLIC auth endpoints
 * (login, verify-email, forgot/reset-password) act on a user that was
 * just loaded from the database but is NOT yet `req.user` at that
 * point in the request — those call sites pass that user document as
 * `actor` explicitly. Either way, the actor is always a real,
 * server-side-resolved User document — never anything read out of
 * req.body.
 *
 * This function never throws and is safe to call without awaiting
 * (fire-and-forget), matching the notifyXEvent() convention used
 * throughout this codebase — the audit write happens after whatever
 * it's describing has already been committed, so a slow/failed audit
 * write must never delay or fail the HTTP response.
 *
 * @param {import("express").Request|null} req
 * @param {object} params
 * @param {string} params.action - constants/auditActions.js#AUDIT_ACTIONS value
 * @param {string} params.resourceType - constants/auditActions.js#AUDIT_RESOURCE_TYPES value
 * @param {string|null} [params.resourceId]
 * @param {string} [params.description]
 * @param {object} [params.metadata] - small, explicit, safe context (sanitized again regardless — see auditLog.service.js)
 * @param {import("mongoose").Document|null} [params.actor] - explicit actor override for pre-`req.user` flows (login, verify-email, password reset)
 * @returns {Promise<void>}
 */
export async function logAuditAction(
  req,
  { action, resourceType, resourceId = null, description = "", metadata = {}, actor: actorOverride } = {}
) {
  const actingUser = actorOverride || req?.user || null;

  try {
    await createAuditLog({
      actor: actingUser?._id || null,
      actorRole: actingUser?.role || "system",
      action,
      resourceType,
      resourceId,
      description,
      metadata,
      ipAddress: req?.ip || null,
      userAgent: req?.headers?.["user-agent"] || null,
    });
  } catch (error) {
    logger.error("Audit log write failed", { action, resourceType, error: error.message });
  }
}

/**
 * ------------------------------------------------------------
 * logSystemAction
 * ------------------------------------------------------------
 * For events that genuinely happen with no logged-in user and no
 * HTTP request at all behind them (e.g. a future scheduled/cron job).
 * Always actor=null, actorRole="system" (spec section 6) — never a
 * fake user id.
 *
 * NOTE: an inbound webhook (e.g. the Razorpay webhook in
 * payment.controller.js) DOES have a `req` — it's just unauthenticated
 * (no req.user). Prefer logAuditAction(req, {...}) for those so the
 * caller's IP is still captured; reserve this for contexts with no
 * request object at all.
 *
 * @param {object} params - same shape as logAuditAction's second argument, minus `actor`
 * @returns {Promise<void>}
 */
export async function logSystemAction({ action, resourceType, resourceId = null, description = "", metadata = {} } = {}) {
  try {
    await createAuditLog({
      actor: null,
      actorRole: "system",
      action,
      resourceType,
      resourceId,
      description,
      metadata,
      ipAddress: null,
      userAgent: null,
    });
  } catch (error) {
    logger.error("System audit log write failed", { action, resourceType, error: error.message });
  }
}

export default { logAuditAction, logSystemAction };
