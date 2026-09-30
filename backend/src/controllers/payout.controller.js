import {
  getWorkerBalance,
  getWorkerPayoutHistory,
  listWorkerBalances,
  createPayout,
  completePayout,
  cancelPayout,
  listPayouts,
  getPayout,
  exportPayoutsCsv,
  shapePayout,
  PayoutError,
} from "../services/payout.service.js";
import { sendNotification } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";
import { logAuditAction } from "../utils/auditLogger.js";
import logger from "../utils/logger.js";

/**
 * Worker payouts. Admin handlers are mounted under /settlements/payouts
 * (protect + authorize("admin") + requirePermission("manage_settlements"));
 * worker handlers under /earnings (protect + authorize("worker")) and always
 * scope to req.user._id. No amounts are ever read from request bodies.
 */

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (error) {
      if (error instanceof PayoutError) {
        return res.status(error.statusCode || 400).json({ success: false, message: error.message });
      }
      next(error);
    }
  };
}

// ---------------- worker ----------------

export const getMyBalance = handle(async (req, res) => {
  const balance = await getWorkerBalance(req.user._id);
  res.status(200).json({ success: true, balance });
});

export const getMyPayouts = handle(async (req, res) => {
  const { page, limit, status, from, to } = req.query;
  const result = await getWorkerPayoutHistory(req.user._id, { page, limit, status, from, to });
  res.status(200).json({ success: true, ...result });
});

// ---------------- admin ----------------

export const adminListBalances = handle(async (req, res) => {
  const { page, limit } = req.query;
  const result = await listWorkerBalances(req.user, { page, limit });
  res.status(200).json({ success: true, ...result });
});

export const adminCreatePayout = handle(async (req, res) => {
  const { workerId, paymentIds, adjustmentAmount, adjustmentReason, notes } = req.body || {};
  const payout = await createPayout(req.user, { workerId, paymentIds, adjustmentAmount, adjustmentReason, notes });

  logAuditAction(req, {
    action: AUDIT_ACTIONS.PAYOUT_CREATED,
    resourceType: AUDIT_RESOURCE_TYPES.WORKER_PAYOUT,
    resourceId: payout._id,
    description: "Worker payout created",
    metadata: { workerId: String(payout.worker), netAmount: payout.netAmount, adjustmentAmount: payout.adjustmentAmount, paymentCount: payout.paymentCount },
  });

  res.status(201).json({ success: true, payout: shapePayout(payout.toObject()) });
});

export const adminCompletePayout = handle(async (req, res) => {
  const { reference, notes } = req.body || {};
  const payout = await completePayout(req.user, req.params.id, { reference, notes });

  logAuditAction(req, {
    action: AUDIT_ACTIONS.PAYOUT_COMPLETED,
    resourceType: AUDIT_RESOURCE_TYPES.WORKER_PAYOUT,
    resourceId: payout._id,
    description: "Worker payout recorded as paid",
    metadata: { workerId: String(payout.worker), netAmount: payout.netAmount, reference: payout.reference },
  });

  sendNotification({
    recipientId: payout.worker,
    room: ROOMS.worker(String(payout.worker)),
    event: SOCKET_EVENTS.PAYOUT_COMPLETED,
    type: NOTIFICATION_TYPES.PAYOUT_COMPLETED,
    title: "Payout sent",
    message: `A payout of ₹${payout.netAmount} has been recorded for your completed jobs.`,
    data: { payoutId: payout._id, amount: payout.netAmount },
  }).catch((error) => logger.error("Notification delivery failed", { event: SOCKET_EVENTS.PAYOUT_COMPLETED, error: error.message }));

  res.status(200).json({ success: true, payout: shapePayout(payout.toObject()) });
});

export const adminCancelPayout = handle(async (req, res) => {
  const { payout, alreadyCancelled } = await cancelPayout(req.user, req.params.id, { reason: (req.body || {}).reason });

  if (!alreadyCancelled) {
    logAuditAction(req, {
      action: AUDIT_ACTIONS.PAYOUT_CANCELLED,
      resourceType: AUDIT_RESOURCE_TYPES.WORKER_PAYOUT,
      resourceId: payout._id,
      description: "Pending worker payout cancelled",
      metadata: { workerId: String(payout.worker), netAmount: payout.netAmount },
    });
  }
  res.status(200).json({ success: true, alreadyCancelled, payout: shapePayout(payout.toObject()) });
});

export const adminListPayouts = handle(async (req, res) => {
  const { page, limit, status, from, to, worker } = req.query;
  const result = await listPayouts(req.user, { page, limit, status, from, to, worker });
  res.status(200).json({ success: true, ...result });
});

export const adminGetPayout = handle(async (req, res) => {
  const payout = await getPayout(req.user, req.params.id);
  res.status(200).json({ success: true, payout });
});

export const adminExportPayouts = handle(async (req, res) => {
  const { status, from, to, worker } = req.query;
  const csv = await exportPayoutsCsv(req.user, { status, from, to, worker });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="worker-payouts-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.status(200).send(csv);
});
