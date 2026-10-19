import mongoose from "mongoose";
import Payment, { PAYMENT_METHODS_VALUES } from "../models/Payment.js";
import Booking from "../models/Booking.js";
import { canManageCity } from "../utils/scope.js";
import { sendNotification } from "../services/notification.service.js";
import { SOCKET_EVENTS, NOTIFICATION_TYPES, ROOMS } from "../constants/socketEvents.js";
import { getRazorpayClient, isRazorpayConfigured } from "../config/razorpay.js";
import { verifyCheckoutSignature, verifyWebhookSignature } from "../utils/razorpaySignature.js";
import { withTransaction } from "../utils/withTransaction.js";
import { calculateAndApplyCommission } from "../services/commission.service.js";
import { logAuditAction } from "../utils/auditLogger.js";
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from "../constants/auditActions.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * PAYMENT CONTROLLER — PHASE 5A (payment infrastructure only)
 * ============================================================
 *
 * Reuses the existing Booking model/lifecycle, the existing
 * protect/authorize middleware, the existing notification service
 * and the existing Socket.IO delivery pipeline — no parallel
 * architecture is introduced for any of those.
 *
 * PHASE 5B-1 (commission engine) is now wired in: every place a
 * payment transitions to paymentStatus="paid" — verifyPayment,
 * razorpayWebhook, markCashCollected — calls the SAME
 * services/commission.service.js instead of computing anything
 * itself. Still NOT implemented here (later Phase 5B parts): worker
 * wallet, worker earnings payouts, cash settlement, payouts.
 * ============================================================
 */

// Fire-and-forget wrapper, mirrors booking.controller.js's notifyBookingEvent
// — a notification failure must never fail the payment response itself,
// since the payment state has already been durably committed by then.
function notifyPaymentEvent(payload) {
  sendNotification(payload).catch((error) => {
    logger.error("Notification delivery failed", { event: payload.event, error: error.message });
  });
}

/**
 * Loads a booking and confirms `req.user` (a customer) actually owns it.
 * 404 (not 403) when it's not theirs, so this endpoint can't be used to
 * probe which booking ids exist — same convention as booking.controller.js.
 */
async function loadOwnBooking(req, res) {
  const { bookingId } = req.body;

  if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
    res.status(400).json({ success: false, message: "A valid bookingId is required" });
    return null;
  }

  const booking = await Booking.findById(bookingId);
  if (!booking || booking.user.toString() !== req.user._id.toString()) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }

  return booking;
}

/**
 * Whether a booking is currently in a state a payment can be created
 * against. Both cash and online payments only make sense once the job
 * is actually completed and priced (see spec section 18 — "Booking
 * Payment Rules": completion always comes first for both methods).
 */
function isBookingPayable(booking) {
  return booking.status === "completed";
}

// ------------------------------------------------------------
// Per-booking payment lease — duplicate-payment guard
// ------------------------------------------------------------
// Only one request at a time may create a payment for a booking. The lease
// is a conditional single-document write on the booking (so it is atomic on
// MongoDB) and expires on its own, so a crashed request cannot lock a booking.
const PAYMENT_LEASE_MS = 30 * 1000;
const IN_FLIGHT_PAYMENT_STATUSES = ["pending", "processing"];

async function acquirePaymentLease(bookingId) {
  const now = new Date();
  const lease = new Date(now.getTime() + PAYMENT_LEASE_MS);
  const acquired = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      $or: [{ paymentLeaseUntil: null }, { paymentLeaseUntil: { $lt: now } }],
    },
    { $set: { paymentLeaseUntil: lease } },
    { new: true }
  );
  return acquired ? lease : null;
}

async function releasePaymentLease(bookingId, lease) {
  // Only clears the lease this request actually holds.
  await Booking.updateOne({ _id: bookingId, paymentLeaseUntil: lease }, { $set: { paymentLeaseUntil: null } });
}

/** Replies with an already in-flight payment instead of creating a second one. */
function respondWithInFlightPayment(res, existing, paymentMethod) {
  if (existing.paymentMethod !== paymentMethod) {
    return res.status(409).json({
      success: false,
      message: `A ${existing.paymentMethod} payment is already in progress for this booking`,
    });
  }

  if (paymentMethod === "cash") {
    return res.status(200).json({
      success: true,
      payment: existing,
      message: "You will pay the worker directly after the service.",
    });
  }

  // online — reuse the already-created Razorpay order rather than
  // creating a duplicate order at the gateway.
  return res.status(200).json({
    success: true,
    payment: existing,
    order: {
      id: existing.gatewayOrderId,
      amount: Math.round(existing.amount * 100),
      currency: existing.currency,
      key: process.env.RAZORPAY_KEY_ID,
    },
  });
}

/**
 * ============================================================
 * POST /api/v1/payments/create-order
 * User only. Body: { bookingId, paymentMethod: "cash" | "online" }
 *
 * Handles BOTH payment methods through one endpoint (see spec
 * section 8/11) since the first three steps — validate booking,
 * derive amount server-side, create the Payment record — are
 * identical for cash and online; only the last step (create a
 * Razorpay order) differs.
 *
 * Amount is ALWAYS derived from booking.price on the server —
 * amount/workerId/userId sent by the client are never used for
 * anything but readability of intent; every value that matters is
 * re-derived from the DB.
 * ============================================================
 */
export async function createPayment(req, res, next) {
  try {
    const { paymentMethod } = req.body;

    if (!PAYMENT_METHODS_VALUES.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: `paymentMethod must be one of: ${PAYMENT_METHODS_VALUES.join(", ")}`,
      });
    }

    const booking = await loadOwnBooking(req, res);
    if (!booking) return;

    if (!isBookingPayable(booking)) {
      return res.status(400).json({
        success: false,
        message: "This booking must be completed before payment can be initiated",
      });
    }

    if (booking.paymentStatus === "paid") {
      return res.status(409).json({ success: false, message: "This booking has already been paid" });
    }

    if (!booking.price || booking.price <= 0) {
      return res.status(400).json({
        success: false,
        message: "This booking does not have a valid amount set yet",
      });
    }

    // Acquire the per-booking lease BEFORE the in-flight check, so the check
    // and the create cannot be interleaved with another request's create.
    const lease = await acquirePaymentLease(booking._id);
    if (!lease) {
      const inFlight = await Payment.findOne({
        booking: booking._id,
        paymentStatus: { $in: IN_FLIGHT_PAYMENT_STATUSES },
      }).sort({ createdAt: -1 });
      if (inFlight) return respondWithInFlightPayment(res, inFlight, paymentMethod);
      return res.status(409).json({
        success: false,
        message: "A payment is already being prepared for this booking. Please try again in a moment.",
      });
    }

    try {
      // Idempotency / duplicate-payment guard: reuse an existing
      // in-flight (pending/processing) payment for this booking instead
      // of spawning a second one every time the user re-opens the
      // payment screen. Terminal states (failed/cancelled) are fine to
      // retry — a fresh Payment doc is created for those.
      const existing = await Payment.findOne({
        booking: booking._id,
        paymentStatus: { $in: ["pending", "processing"] },
      }).sort({ createdAt: -1 });

      if (existing) {
        return respondWithInFlightPayment(res, existing, paymentMethod);
      }

      const amount = booking.price;

      if (paymentMethod === "cash") {
        const payment = await Payment.create({
          booking: booking._id,
          user: booking.user,
          worker: booking.worker,
          amount,
          currency: "INR",
          paymentMethod: "cash",
          paymentStatus: "pending",
        });

        booking.paymentMethod = "cash";
        booking.paymentStatus = "pending";
        booking.paymentId = payment._id;
        booking.totalAmount = amount;
        await booking.save();

        logAuditAction(req, {
          action: AUDIT_ACTIONS.PAYMENT_CREATED,
          resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
          resourceId: payment._id,
          description: "Cash payment record created for a completed booking",
          metadata: { bookingId: booking._id, paymentMethod: "cash", amount },
        });

        return res.status(201).json({
          success: true,
          payment,
          message: "You will pay the worker directly after the service.",
        });
      }

      // ---- online ----
      if (!isRazorpayConfigured()) {
        return res.status(503).json({
          success: false,
          message: "Online payments are not available right now. Please choose Cash instead.",
        });
      }

      const razorpay = getRazorpayClient();

      const payment = await Payment.create({
        booking: booking._id,
        user: booking.user,
        worker: booking.worker,
        amount,
        currency: "INR",
        paymentMethod: "online",
        paymentStatus: "pending",
      });

      let order;
      try {
        order = await razorpay.orders.create({
          amount: Math.round(amount * 100), // Razorpay expects paise
          currency: "INR",
          receipt: payment._id.toString(),
          notes: { bookingId: booking._id.toString(), paymentId: payment._id.toString() },
        });
      } catch (gatewayError) {
        payment.paymentStatus = "failed";
        payment.statusReason = "Failed to create gateway order";
        await payment.save();
        logger.error("Razorpay order creation failed", {
          requestId: req.requestId,
          service: "razorpay",
          operation: "orders.create",
          error: gatewayError.message,
        });
        return res.status(502).json({ success: false, message: "Could not start the online payment. Please try again." });
      }

      payment.gatewayOrderId = order.id;
      payment.paymentGateway = "razorpay";
      payment.paymentStatus = "processing";
      await payment.save();

      booking.paymentMethod = "online";
      booking.paymentStatus = "processing";
      booking.paymentId = payment._id;
      booking.totalAmount = amount;
      await booking.save();

      logAuditAction(req, {
        action: AUDIT_ACTIONS.PAYMENT_CREATED,
        resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
        resourceId: payment._id,
        description: "Online payment record created and gateway order opened",
        metadata: { bookingId: booking._id, paymentMethod: "online", amount, gatewayOrderId: order.id },
      });

      res.status(201).json({
        success: true,
        payment,
        order: {
          id: order.id,
          amount: order.amount,
          currency: order.currency,
          key: process.env.RAZORPAY_KEY_ID, // public key only — secret never leaves the server
        },
      });
    } finally {
      await releasePaymentLease(booking._id, lease);
    }
  } catch (error) {
    next(error);
  }
}

/**
 * ============================================================
 * POST /api/v1/payments/verify
 * User only. Body: { paymentId, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *
 * The ONLY thing that can mark an online payment "paid" is a valid
 * Razorpay signature recomputed server-side — the frontend's own
 * claim of success (e.g. `{ paymentStatus: "paid" }`) is never
 * accepted as proof, per spec section 9.
 * ============================================================
 */
export async function verifyPayment(req, res, next) {
  try {
    const { paymentId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!paymentId || !mongoose.isValidObjectId(paymentId)) {
      return res.status(400).json({ success: false, message: "A valid paymentId is required" });
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "razorpay_order_id, razorpay_payment_id and razorpay_signature are required",
      });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment || payment.user.toString() !== req.user._id.toString()) {
      return res.status(404).json({ success: false, message: "Payment not found" });
    }

    if (payment.paymentMethod !== "online") {
      return res.status(400).json({ success: false, message: "This payment is not an online payment" });
    }

    // Already-verified — respond idempotently instead of erroring, in
    // case the frontend retries the verify call after a network blip.
    if (payment.paymentStatus === "paid") {
      return res.status(200).json({ success: true, payment });
    }

    if (payment.paymentStatus !== "processing") {
      return res.status(400).json({
        success: false,
        message: `Payment is in '${payment.paymentStatus}' state and cannot be verified`,
      });
    }

    if (payment.gatewayOrderId !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: "Order mismatch — cannot verify this payment" });
    }

    const valid = verifyCheckoutSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      secret: process.env.RAZORPAY_KEY_SECRET,
    });

    if (!valid) {
      payment.paymentStatus = "failed";
      payment.statusReason = "Signature verification failed";
      await payment.save();

      await Booking.findByIdAndUpdate(payment.booking, { paymentStatus: "failed" });

      logAuditAction(req, {
        action: AUDIT_ACTIONS.PAYMENT_FAILED,
        resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
        resourceId: payment._id,
        description: "Online payment signature verification failed",
        metadata: { bookingId: payment.booking, reason: "signature_verification_failed" },
      });

      notifyPaymentEvent({
        recipientId: payment.user,
        room: ROOMS.user(payment.user.toString()),
        event: SOCKET_EVENTS.PAYMENT_FAILED,
        type: NOTIFICATION_TYPES.PAYMENT_FAILED,
        title: "Payment failed",
        message: "We couldn't verify your payment. Please try again.",
        data: { bookingId: payment.booking, paymentId: payment._id },
      });

      return res.status(400).json({ success: false, message: "Payment verification failed" });
    }

    await withTransaction(async (session) => {
      payment.paymentStatus = "paid";
      payment.transactionId = razorpay_payment_id;
      payment.paymentGateway = "razorpay";
      payment.paidAt = new Date();

      // Phase 5B-1: commission is calculated in the SAME write as the
      // status flip — skipSave defers persistence to the single
      // payment.save() below so status + commission land atomically.
      await calculateAndApplyCommission(payment, { session, skipSave: true });

      await payment.save({ session: session || undefined });

      await Booking.findByIdAndUpdate(
        payment.booking,
        { paymentStatus: "paid", paymentId: payment._id },
        { session: session || undefined }
      );
    });

    logAuditAction(req, {
      action: AUDIT_ACTIONS.PAYMENT_VERIFIED,
      resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
      resourceId: payment._id,
      description: "Online payment verified via Razorpay checkout signature",
      metadata: { bookingId: payment.booking, amount: payment.amount },
    });

    notifyPaymentEvent({
      recipientId: payment.user,
      room: ROOMS.user(payment.user.toString()),
      event: SOCKET_EVENTS.PAYMENT_SUCCESS,
      type: NOTIFICATION_TYPES.PAYMENT_SUCCESS,
      title: "Payment successful",
      message: "Your online payment was successful.",
      data: { bookingId: payment.booking, paymentId: payment._id, amount: payment.amount },
    });

    res.status(200).json({ success: true, payment });
  } catch (error) {
    if (error?.name === "CommissionError") {
      logger.error("Commission calculation failed during payment verification", {
        requestId: req.requestId,
        error: error.message,
      });
    }
    next(error);
  }
}

/**
 * ============================================================
 * POST /api/v1/payments/webhook
 * No `protect` — Razorpay calls this server-to-server. The webhook
 * SIGNATURE is the authentication mechanism here, verified over the
 * raw request body (see server.js, which stashes `req.rawBody` in the
 * express.json() verify hook specifically so this route can check it).
 *
 * Idempotent by design: re-delivery of the same event must not create
 * duplicate Payment docs or flip an already-paid payment around.
 * Webhook is a backstop for the primary verify flow above (e.g. the
 * user closes the tab right after paying, before /verify fires) —
 * never the only path to "paid" in normal operation.
 * ============================================================
 */
export async function razorpayWebhook(req, res) {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret) {
      logger.error("Razorpay webhook secret is not configured", { requestId: req.requestId, service: "razorpay" });
      return res.status(503).json({ success: false, message: "Webhook not configured" });
    }

    const valid = verifyWebhookSignature({
      rawBody: req.rawBody,
      signature,
      secret,
    });

    if (!valid) {
      return res.status(400).json({ success: false, message: "Invalid webhook signature" });
    }

    const event = req.body?.event;
    const entity = req.body?.payload?.payment?.entity;

    if (!entity) {
      // Nothing actionable — acknowledge so Razorpay doesn't retry forever.
      return res.status(200).json({ success: true });
    }

    const payment = await Payment.findOne({ gatewayOrderId: entity.order_id });
    if (!payment) {
      // Order not created through our API (or already cleaned up) — ack and move on.
      return res.status(200).json({ success: true });
    }

    // Idempotency guard — repeated delivery of an event we've already
    // applied must be a strict no-op.
    if (payment.paymentStatus === "paid" || payment.paymentStatus === "refunded") {
      return res.status(200).json({ success: true });
    }

    if (event === "payment.captured") {
      // Phase 3 — the captured amount and currency must equal what this server stored
      // when the order was created. Razorpay binds the amount to the order, so a
      // mismatch is an anomaly to review, never a success. Fail closed: record the
      // payment as failed with a reason, leave the booking untouched, and acknowledge
      // so Razorpay does not retry. The captured funds need manual reconciliation,
      // because no automated refund flow exists yet.
      const expectedPaise = Math.round(Number(payment.amount) * 100);
      const amountMatches = Number(entity.amount) === expectedPaise;
      const currencyMatches = String(entity.currency || "INR") === String(payment.currency || "INR");

      if (!amountMatches || !currencyMatches) {
        logger.error("Razorpay captured amount/currency does not match the stored payment — payment NOT marked paid; manual reconciliation required", {
          requestId: req.requestId,
          service: "razorpay",
          paymentId: String(payment._id),
        });

        await Payment.updateOne(
          { _id: payment._id, paymentStatus: { $in: ["pending", "processing"] } },
          {
            $set: {
              paymentStatus: "failed",
              statusReason: "gateway_amount_mismatch",
              paymentGateway: "razorpay",
              transactionId: entity.id,
            },
          }
        );

        logAuditAction(req, {
          action: AUDIT_ACTIONS.PAYMENT_FAILED,
          resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
          resourceId: payment._id,
          description: "Razorpay capture amount or currency mismatch; payment not marked paid",
          metadata: { bookingId: payment.booking, reason: "gateway_amount_mismatch" },
        });

        return res.status(200).json({ success: true, received: true });
      }

      await withTransaction(async (session) => {
        payment.paymentStatus = "paid";
        payment.transactionId = entity.id;
        payment.paymentGateway = "razorpay";
        payment.paidAt = new Date();

        // Phase 5B-1: same commission service as verifyPayment/cash —
        // idempotent, so a redelivered webhook for an already-paid,
        // already-calculated payment (guarded above too) never double-charges.
        await calculateAndApplyCommission(payment, { session, skipSave: true });

        await payment.save({ session: session || undefined });

        await Booking.findByIdAndUpdate(
          payment.booking,
          { paymentStatus: "paid", paymentId: payment._id },
          { session: session || undefined }
        );
      });

      // Webhook requests are unauthenticated (no req.user) by design —
      // logAuditAction(req, ...) still captures the caller's IP while
      // correctly recording actor=null/actorRole="system" (see
      // utils/auditLogger.js's own note on preferring this over
      // logSystemAction whenever a `req` is available).
      logAuditAction(req, {
        action: AUDIT_ACTIONS.PAYMENT_VERIFIED,
        resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
        resourceId: payment._id,
        description: "Online payment verified via Razorpay webhook (payment.captured)",
        metadata: { bookingId: payment.booking, amount: payment.amount },
      });

      notifyPaymentEvent({
        recipientId: payment.user,
        room: ROOMS.user(payment.user.toString()),
        event: SOCKET_EVENTS.PAYMENT_SUCCESS,
        type: NOTIFICATION_TYPES.PAYMENT_SUCCESS,
        title: "Payment successful",
        message: "Your online payment was successful.",
        data: { bookingId: payment.booking, paymentId: payment._id, amount: payment.amount },
      });
    } else if (event === "payment.failed") {
      payment.paymentStatus = "failed";
      payment.statusReason = "Gateway reported payment.failed";
      await payment.save();

      await Booking.findByIdAndUpdate(payment.booking, { paymentStatus: "failed" });

      logAuditAction(req, {
        action: AUDIT_ACTIONS.PAYMENT_FAILED,
        resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
        resourceId: payment._id,
        description: "Razorpay webhook reported payment.failed",
        metadata: { bookingId: payment.booking },
      });

      notifyPaymentEvent({
        recipientId: payment.user,
        room: ROOMS.user(payment.user.toString()),
        event: SOCKET_EVENTS.PAYMENT_FAILED,
        type: NOTIFICATION_TYPES.PAYMENT_FAILED,
        title: "Payment failed",
        message: "Your online payment failed.",
        data: { bookingId: payment.booking, paymentId: payment._id },
      });
    }

    res.status(200).json({ success: true });
  } catch (error) {
    logger.error("Razorpay webhook processing error", {
      requestId: req.requestId,
      service: "razorpay",
      operation: "webhook",
      error: error.message,
    });
    // Still ack 200 for signature-verified-but-processing-failed cases is
    // debatable; safer to 500 so Razorpay retries a transient failure.
    res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
}

/**
 * ============================================================
 * PATCH /api/v1/payments/:paymentId/cash-collected
 * Worker only. Confirms a cash payment was physically collected.
 *
 * Every check below is mandatory (spec section 4):
 *   1. protect              → req.user is a real, active, logged-in user
 *   2. authorize("worker")  → route-level, see routes/payment.routes.js
 *   3. worker owns the booking → compared against req.user._id, never
 *      any workerId the client might send
 *   4. booking.status === "completed"
 *   5. payment.paymentMethod === "cash"
 *   6. payment.paymentStatus === "pending" (prevents double collection)
 * ============================================================
 */
export async function markCashCollected(req, res, next) {
  try {
    const { paymentId } = req.params;

    if (!mongoose.isValidObjectId(paymentId)) {
      return res.status(400).json({ success: false, message: "Invalid paymentId" });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json({ success: false, message: "Payment not found" });
    }

    // Ownership check uses req.user._id exclusively — the request body
    // is never consulted for "who is collecting this".
    if (payment.worker.toString() !== req.user._id.toString()) {
      return res.status(404).json({ success: false, message: "Payment not found" });
    }

    const booking = await Booking.findById(payment.booking);
    if (!booking || booking.worker.toString() !== req.user._id.toString()) {
      return res.status(404).json({ success: false, message: "Payment not found" });
    }

    if (booking.status !== "completed") {
      return res.status(400).json({
        success: false,
        message: "Cash can only be marked collected after the booking is completed",
      });
    }

    if (payment.paymentMethod !== "cash") {
      return res.status(400).json({ success: false, message: "This payment is not a cash payment" });
    }

    if (payment.paymentStatus === "paid") {
      return res.status(409).json({ success: false, message: "Cash for this booking has already been collected" });
    }

    if (payment.paymentStatus !== "pending") {
      return res.status(400).json({
        success: false,
        message: `Payment is in '${payment.paymentStatus}' state and cannot be collected`,
      });
    }

    await withTransaction(async (session) => {
      payment.paymentStatus = "paid";
      payment.paidAt = new Date();

      // Phase 5B-1: worker has now collected the full cash amount from
      // the customer — calculate the commission KaamSetu is owed and
      // record it as "due" (settlement itself is Phase 5B-3), in the
      // same write as the status flip.
      await calculateAndApplyCommission(payment, { session, skipSave: true });

      await payment.save({ session: session || undefined });

      await Booking.findByIdAndUpdate(
        booking._id,
        { paymentStatus: "paid", paymentId: payment._id },
        { session: session || undefined }
      );
    });

    logAuditAction(req, {
      action: AUDIT_ACTIONS.CASH_PAYMENT_CONFIRMED,
      resourceType: AUDIT_RESOURCE_TYPES.PAYMENT,
      resourceId: payment._id,
      description: "Worker confirmed cash payment collected",
      metadata: { bookingId: booking._id, amount: payment.amount },
    });

    notifyPaymentEvent({
      recipientId: payment.user,
      room: ROOMS.user(payment.user.toString()),
      event: SOCKET_EVENTS.PAYMENT_CASH_COLLECTED,
      type: NOTIFICATION_TYPES.PAYMENT_CASH_COLLECTED,
      title: "Cash payment confirmed",
      message: "Your worker confirmed they collected the cash payment.",
      data: { bookingId: booking._id, paymentId: payment._id, amount: payment.amount },
    });

    res.status(200).json({ success: true, payment });
  } catch (error) {
    if (error?.name === "CommissionError") {
      logger.error("Commission calculation failed during cash-collected confirmation", {
        requestId: req.requestId,
        error: error.message,
      });
    }
    next(error);
  }
}

/**
 * ============================================================
 * GET /api/v1/payments/my
 * Role-aware: a customer sees payments they made, a worker sees
 * payments tied to bookings assigned to them. Returns Payment
 * documents as-is, which now include the Phase 5B-1 commission
 * breakdown (commissionRate/commissionAmount/workerAmount/
 * commissionStatus) once calculated — no separate earnings
 * aggregation/dashboard here, that's Phase 5B-2.
 * ============================================================
 */
export async function listMyPayments(req, res, next) {
  try {
    const filter =
      req.user.role === "worker" ? { worker: req.user._id } : { user: req.user._id };

    const payments = await Payment.find(filter)
      .populate("booking", "category address city status scheduledFor")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: payments.length, payments });
  } catch (error) {
    next(error);
  }
}

/**
 * ============================================================
 * GET /api/v1/payments/:id
 * Visibility mirrors getBookingById's convention:
 *   user        → only if it's their own payment
 *   worker      → only if it's tied to their booking
 *   admin       → only if manage_payments permission + booking city in scope
 *   super_admin → any payment
 * ============================================================
 */
export async function getPaymentById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid payment id" });
    }

    const payment = await Payment.findById(id).populate(
      "booking",
      "category address city status scheduledFor price"
    );

    if (!payment) {
      return res.status(404).json({ success: false, message: "Payment not found" });
    }

    const requester = req.user;

    if (requester.role === "user") {
      if (payment.user.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Payment not found" });
      }
    } else if (requester.role === "worker") {
      if (payment.worker.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Payment not found" });
      }
    } else if (requester.role === "admin") {
      if (!requester.hasPermission("manage_payments") || !canManageCity(requester, payment.booking?.city)) {
        return res.status(403).json({ success: false, message: "You do not have access to this payment" });
      }
    }
    // super_admin: no restriction

    res.status(200).json({ success: true, payment });
  } catch (error) {
    next(error);
  }
}

/**
 * ============================================================
 * GET /api/v1/payments/booking/:bookingId
 * Returns every payment attempt (most recent first) for one booking.
 * Authorization mirrors getBookingById exactly, since "can you see
 * this booking" and "can you see its payments" are the same question.
 * ============================================================
 */
export async function getPaymentsForBooking(req, res, next) {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: "Invalid booking id" });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    const requester = req.user;

    if (requester.role === "user") {
      if (booking.user.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }
    } else if (requester.role === "worker") {
      if (booking.worker.toString() !== requester._id.toString()) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }
    } else if (requester.role === "admin") {
      if (!requester.hasPermission("manage_payments") || !canManageCity(requester, booking.city)) {
        return res.status(403).json({ success: false, message: "This booking is outside your managed cities" });
      }
    }
    // super_admin: no restriction

    const payments = await Payment.find({ booking: booking._id }).sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: payments.length, payments });
  } catch (error) {
    next(error);
  }
}
