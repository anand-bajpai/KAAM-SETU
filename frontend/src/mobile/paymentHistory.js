/**
 * A booking belongs in the Payments tab only when a payment exists for it.
 * Every booking starts with paymentStatus "pending", so that field alone would
 * list requests that never reached payment (including cancelled ones) as
 * "Pending" payments.
 */
export function hasPaymentRecord(booking) {
  if (!booking) return false;
  if (booking.totalAmount != null) return true;
  return Boolean(booking.paymentStatus) && booking.paymentStatus !== "pending";
}
