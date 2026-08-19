import {
  settleCashCommission,
  getSettlementHistory,
  getDueCommissions,
  SettlementError,
} from "../services/settlement.service.js";
import { sendNotification } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * SETTLEMENT CONTROLLER — PHASE 5B-3
 * ============================================================
 *
 * Every handler here is admin/super_admin only, enforced at the
 * route level (protect + authorize("admin") + requirePermission
 * ("manage_settlements") — see routes/settlement.routes.js), plus the
 * additional resource-specific checks (business state, admin city
 * scope) performed inside services/settlement.service.js. No
 * business logic lives here — handlers just call the service and
 * shape the HTTP response, mirroring earnings.controller.js.
 * ============================================================
 */

// Fire-and-forget wrapper — mirrors payment.controller.js's
// notifyPaymentEvent. A notification failure must never fail the
// settlement response itself, since the settlement has already been
// durably committed by the time this runs.
function notifySettlementEvent(payload) {
  sendNotification(payload).catch((error) => {
    logger.error("Notification delivery failed", { event: payload.event, error: error.message });
  });
}

function shapeSettlementResponse(settlement, payment) {
  return {
    id: settlement._id,
    paymentId: payment._id,
    workerId: settlement.worker,
    amount: settlement.amount,
    status: settlement.status,
    settledBy: settlement.settledBy,
    settledAt: settlement.settledAt,
    notes: settlement.notes,
    reference: settlement.reference,
  };
}

/**
 * ============================================================
 * POST /api/v1/settlements/commission/:paymentId
 * Admin / super_admin only. Body (optional): { notes, reference }
 *
 * The settlement amount is NEVER read from the request body — it is
 * always payment.commissionAmount, resolved entirely server-side
 * inside services/settlement.service.js (spec sections 4, 28).
 * ============================================================
 */
export async function settleCommission(req, res, next) {
  try {
    const { paymentId } = req.params;
    const { notes, reference } = req.body || {};

    const { settlement, payment } = await settleCashCommission(paymentId, req.user, {
      notes: typeof notes === "string" ? notes.slice(0, 500) : "",
      reference: typeof reference === "string" ? reference.slice(0, 200) : "",
    });

    notifySettlementEvent({
      recipientId: payment.worker,
      room: ROOMS.worker(payment.worker.toString()),
      event: SOCKET_EVENTS.COMMISSION_SETTLED,
      type: NOTIFICATION_TYPES.COMMISSION_SETTLED,
      title: "Commission settled",
      message: "Platform commission for one of your cash payments has been settled.",
      data: { paymentId: payment._id, amount: settlement.amount },
    });

    res.status(200).json({ success: true, settlement: shapeSettlementResponse(settlement, payment) });
  } catch (error) {
    if (error instanceof SettlementError) {
      const body = { success: false, message: error.message };
      if (error.existingSettlement) {
        body.settlement = {
          id: error.existingSettlement._id,
          status: error.existingSettlement.status,
          settledAt: error.existingSettlement.settledAt,
        };
      }
      return res.status(error.statusCode || 400).json(body);
    }
    next(error);
  }
}

/**
 * ============================================================
 * GET /api/v1/settlements/commission
 * Admin / super_admin only.
 * Query: page, limit, status, from, to
 * ============================================================
 */
export async function listSettlementHistory(req, res, next) {
  try {
    const { page, limit, status, from, to } = req.query;
    const { settlements, pagination } = await getSettlementHistory(req.user, { page, limit, status, from, to });

    res.status(200).json({ success: true, pagination, settlements });
  } catch (error) {
    if (error instanceof SettlementError) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
    next(error);
  }
}

/**
 * ============================================================
 * GET /api/v1/settlements/commission/due
 * Admin / super_admin only. Drives the "Settle Commission" action
 * list — cash + paid + commissionStatus="due" payments, city-scoped.
 * Query: page, limit
 * ============================================================
 */
export async function listDueCommissions(req, res, next) {
  try {
    const { page, limit } = req.query;
    const { payments, pagination } = await getDueCommissions(req.user, { page, limit });

    res.status(200).json({ success: true, pagination, payments });
  } catch (error) {
    if (error instanceof SettlementError) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
    next(error);
  }
}
