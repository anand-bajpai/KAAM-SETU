import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { isAccessTokenRevoked } from "../utils/tokens.js";
import { logAuditAction } from "../utils/auditLogger.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";

/**
 * Verifies the JWT sent in `Authorization: Bearer <token>` and attaches
 * the logged-in user to `req.user`. Use on any route that requires login.
 */
export async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

    if (!token) {
      return res.status(401).json({ success: false, message: "Not authorized — no token provided" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Not authorized — user not found or inactive" });
    }

    // Phase 3: tokens issued before a password change/reset or logout-all are revoked.
    if (isAccessTokenRevoked(decoded, user)) {
      return res.status(401).json({ success: false, message: "Session has been revoked — please sign in again" });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: "Not authorized — invalid or expired token" });
  }
}

/**
 * Restricts a route to one or more roles. Must run after `protect`.
 *
 *   router.get("/admin-only", protect, authorize("admin", "super_admin"), handler)
 *
 * super_admin is always allowed through, even if not listed, since it
 * sits at the top of the hierarchy — no need to repeat it everywhere.
 */
export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Not authorized" });
    }

    if (req.user.role === "super_admin" || allowedRoles.includes(req.user.role)) {
      return next();
    }

    // PHASE 10C-1 — a role-mismatch 403 is a meaningful, authenticated
    // authorization failure (spec section 26), not the ordinary
    // "logged out"/"expired token" 401 handled in protect() above.
    // Fire-and-forget — see logAuditAction's own docstring.
    logAuditAction(req, {
      action: AUDIT_ACTIONS.UNAUTHORIZED_ACCESS_ATTEMPT,
      resourceType: AUDIT_RESOURCE_TYPES.SYSTEM,
      description: `Role '${req.user.role}' attempted to access a route requiring one of: ${allowedRoles.join(", ")}`,
      metadata: { endpoint: req.originalUrl, method: req.method, requiredRoles: allowedRoles },
    });

    return res.status(403).json({
      success: false,
      message: `Role '${req.user.role}' is not permitted to access this resource`,
    });
  };
}

/**
 * Restricts a route to admins who hold a specific `adminProfile.permissions`
 * entry. Must run after `protect`. super_admin always passes — see
 * `User.hasPermission()` on the model, which this delegates to so the
 * permission rule lives in exactly one place.
 *
 *   router.patch("/:id/verify", protect, authorize("admin"), requirePermission("verify_workers"), verifyWorker)
 */
export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Not authorized" });
    }

    if (!req.user.hasPermission(permission)) {
      // PHASE 10C-1 — same rationale as the authorize() guard above:
      // an authenticated admin missing a specific permission is a
      // meaningful security event worth recording, not routine noise.
      logAuditAction(req, {
        action: AUDIT_ACTIONS.UNAUTHORIZED_ACCESS_ATTEMPT,
        resourceType: AUDIT_RESOURCE_TYPES.SYSTEM,
        description: `Missing required permission '${permission}'`,
        metadata: { endpoint: req.originalUrl, method: req.method, requiredPermission: permission },
      });

      return res.status(403).json({
        success: false,
        message: `Missing required permission: '${permission}'`,
      });
    }

    return next();
  };
}
