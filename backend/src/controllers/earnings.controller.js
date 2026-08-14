import { getWorkerEarnings, getWorkerEarningsHistory, EarningsError } from "../services/earnings.service.js";

/**
 * ============================================================
 * EARNINGS CONTROLLER — PHASE 5B-2
 * ============================================================
 *
 * Every handler here is worker-only (enforced by routes/earnings.routes.js
 * via protect + authorize("worker")) and ALWAYS scopes to req.user._id —
 * a workerId sent via req.query/req.body/params is never read, so there's
 * nothing for a client to spoof to view another worker's earnings.
 *
 * No aggregation/query logic lives here — that's entirely in
 * services/earnings.service.js; these handlers just validate the
 * request, call the service, and shape the HTTP response.
 * ============================================================
 */

/**
 * GET /api/v1/earnings/me
 */
export async function getMyEarnings(req, res, next) {
  try {
    const earnings = await getWorkerEarnings(req.user._id);
    res.status(200).json({ success: true, earnings });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/earnings/history
 * Query: page, limit, from, to, paymentMethod
 */
export async function getMyEarningsHistory(req, res, next) {
  try {
    const { page, limit, from, to, paymentMethod } = req.query;
    const { earnings, pagination } = await getWorkerEarningsHistory(req.user._id, {
      page,
      limit,
      from,
      to,
      paymentMethod,
    });

    res.status(200).json({ success: true, pagination, earnings });
  } catch (error) {
    if (error instanceof EarningsError) {
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
    next(error);
  }
}
