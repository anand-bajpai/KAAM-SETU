import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import { getAuditLogs, getAuditLogByIdHandler } from "../controllers/auditLogController.js";

/**
 * PHASE 10C-2 — audit log read API, mounted at "/admin/audit-logs"
 * (same "/admin/*" convention as routes/adminBooking.routes.js /
 * routes/adminComplaint.routes.js).
 *
 * Every route here requires: authenticated (protect) + role
 * admin/super_admin (authorize — super_admin always passes regardless
 * of the listed roles) + the "view_audit_logs" permission
 * (requirePermission — super_admin bypasses this too, see
 * User.hasPermission). Applied once at the router level rather than
 * repeated per-route. user/worker never reach this router at all —
 * authorize("admin") rejects them with 403 before any controller code
 * runs (spec section 3).
 *
 * Admin city-scope filtering (managedCities) happens inside
 * services/auditLog.service.js, NOT here — this router only decides
 * "is this actor allowed to hit the audit log API at all".
 */
const router = Router();

router.use(protect, authorize("admin"), requirePermission("view_audit_logs"));

router.get("/", getAuditLogs);
router.get("/:id", getAuditLogByIdHandler);

export default router;
