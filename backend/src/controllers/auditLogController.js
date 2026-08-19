import * as auditLogService from "../services/auditLog.service.js";

/**
 * ============================================================
 * AUDIT LOG CONTROLLER — PHASE 10C-2
 * ============================================================
 *
 * Thin HTTP-shaped wrapper — all query-building, pagination, search,
 * and admin city-scope enforcement lives in services/auditLog.service.js.
 * Same thin-controller/fat-service split as controllers/adminBooking.controller.js.
 * ============================================================
 */

function handleServiceError(error, next) {
  if (error instanceof auditLogService.AuditLogQueryError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * GET /api/v1/admin/audit-logs
 * admin (with view_audit_logs permission, scoped to managedCities) /
 * super_admin (global) only — enforced by routes/adminAuditLog.routes.js
 * + services/auditLog.service.js#queryAuditLogs.
 */
export async function getAuditLogs(req, res, next) {
  try {
    const { logs, pagination } = await auditLogService.queryAuditLogs(req.user, req.query);
    res.status(200).json({ success: true, logs, pagination });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/audit-logs/:id
 */
export async function getAuditLogByIdHandler(req, res, next) {
  try {
    const log = await auditLogService.getAuditLogById(req.user, req.params.id);
    res.status(200).json({ success: true, log });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
