import crypto from "crypto";

/**
 * Verifies a Razorpay Checkout ("Payment.verify" step) signature.
 * Razorpay computes: HMAC_SHA256(order_id + "|" + payment_id, key_secret)
 * We must recompute it server-side and compare — the frontend's claim
 * that "paymentStatus: paid" is NEVER trusted on its own (see
 * controllers/payment.controller.js).
 */
export function verifyCheckoutSignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  return timingSafeEqualHex(expected, signature);
}

/**
 * Verifies a Razorpay webhook signature.
 * Razorpay computes: HMAC_SHA256(rawRequestBody, webhookSecret)
 * Must be computed over the exact raw bytes received — NOT a
 * re-serialized JSON.stringify(req.body), which can differ in key
 * order/whitespace and silently break verification.
 */
export function verifyWebhookSignature({ rawBody, signature, secret }) {
  if (!rawBody || !signature || !secret) return false;

  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

  return timingSafeEqualHex(expected, signature);
}

function timingSafeEqualHex(aHex, bHex) {
  try {
    const a = Buffer.from(aHex, "hex");
    const b = Buffer.from(bHex, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
