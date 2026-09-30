import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  settleCommission,
  listSettlementHistory,
  listDueCommissions,
} from "../controllers/settlement.controller.js";
import {
  adminListBalances,
  adminCreatePayout,
  adminCompletePayout,
  adminCancelPayout,
  adminListPayouts,
  adminGetPayout,
  adminExportPayouts,
} from "../controllers/payout.controller.js";

/**
 * ============================================================
 * SETTLEMENT ROUTES — PHASE 5B-3
 * ============================================================
 * Admin / super_admin only (workers and users get a 403 — enforced by
 * authorize("admin"), with super_admin always allowed through per its
 * own rule; unauthenticated callers get a 401 from protect).
 *
 * requirePermission("manage_settlements") additionally requires the
 * "manage_settlements" permission for admins specifically — super_admin
 * always has every permission (see User.hasPermission()). Admin CITY
 * scope is enforced one level deeper, inside settlement.controller.js /
 * settlement.service.js, since that requires the specific payment's
 * booking to be loaded first.
 * ============================================================
 */

const router = Router();

// Declared before "/commission/:paymentId" (POST, so no actual method
// collision here, but kept in this order for readability/consistency
// with worker.routes.js's "/stats before /:id" convention).
router.get(
  "/commission/due",
  protect,
  authorize("admin"),
  requirePermission("manage_settlements"),
  listDueCommissions
);

router.get(
  "/commission",
  protect,
  authorize("admin"),
  requirePermission("manage_settlements"),
  listSettlementHistory
);

router.post(
  "/commission/:paymentId",
  protect,
  authorize("admin"),
  requirePermission("manage_settlements"),
  settleCommission
);

// ---- worker payouts (online earnings owed TO workers) ----
const payoutGuard = [protect, authorize("admin"), requirePermission("manage_settlements")];

// Static paths are declared before "/payouts/:id".
router.get("/payouts/balances", ...payoutGuard, adminListBalances);
router.get("/payouts/export", ...payoutGuard, adminExportPayouts);
router.get("/payouts", ...payoutGuard, adminListPayouts);
router.post("/payouts", ...payoutGuard, adminCreatePayout);
router.get("/payouts/:id", ...payoutGuard, adminGetPayout);
router.patch("/payouts/:id/complete", ...payoutGuard, adminCompletePayout);
router.patch("/payouts/:id/cancel", ...payoutGuard, adminCancelPayout);

export default router;
