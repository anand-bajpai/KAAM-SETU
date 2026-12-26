import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { withTransaction } from "../utils/withTransaction.js";
import { calculateAndApplyCommission } from "./commission.service.js";

export function matchesCapture(payment, entity) {
  return Boolean(entity?.id && entity.order_id === payment.gatewayOrderId &&
    entity.status === "captured" && entity.currency === payment.currency &&
    Number.isSafeInteger(entity.amount) && entity.amount === Math.round(payment.amount * 100));
}

// The checkout response, retries and webhook can arrive concurrently. Re-read
// inside every transaction attempt and only let the winning write emit an event.
// A late capture may supersede a failed attempt on the same gateway order, but
// must never settle a replacement order or undo a refund.
export async function finishPayment(paymentId, { transactionId, failed = false } = {}) {
  return withTransaction(async (session) => {
    const current = await Payment.findById(paymentId).session(session);
    if (!current) return null;
    const online = current.paymentMethod === "online";
    const lateCapture = online && !failed && current.paymentStatus === "failed" &&
      current.statusReason === "Gateway reported payment.failed";
    if (!lateCapture && current.paymentStatus !== (online ? "processing" : "pending")) return null;
    if (online && !failed && !transactionId) return null;

    const bookingFilter = {
      _id: current.booking, user: current.user, worker: current.worker,
      status: "completed", price: current.amount, paymentStatus: { $nin: ["paid", "refunded"] },
      $or: [{ paymentId: current._id }, { paymentId: null }],
    };
    if (!await Booking.exists(bookingFilter).session(session)) return null;

    const previous = current.paymentStatus;
    const fields = { paymentStatus: failed ? "failed" : "paid", statusReason: failed ? "Gateway reported payment.failed" : "" };
    if (!failed) {
      current.paymentStatus = "paid";
      await calculateAndApplyCommission(current, { session, skipSave: true });
      for (const key of ["commissionRate", "commissionAmount", "workerAmount", "commissionStatus"]) {
        fields[key] = current[key];
      }
      fields.paidAt = new Date();
      if (online) Object.assign(fields, { paymentGateway: "razorpay", transactionId });
    }
    const updated = await Payment.findOneAndUpdate(
      { _id: paymentId, paymentStatus: previous }, { $set: fields }, { session, returnDocument: "after" }
    );
    if (!updated) return null;
    const result = await Booking.updateOne(bookingFilter, { $set: {
      paymentId: paymentId, paymentStatus: fields.paymentStatus,
      paymentMethod: current.paymentMethod, totalAmount: current.amount,
    } }, { session });
    if (result.matchedCount !== 1) throw new Error("Booking changed during payment confirmation");
    return updated;
  });
}
