import Razorpay from "razorpay";

/**
 * Lazily-constructed Razorpay client. We don't build this at import
 * time because that would crash server boot (and every other route)
 * in an environment where RAZORPAY_KEY_ID/SECRET simply haven't been
 * configured yet — cash-only deployments should still work fine.
 *
 * RAZORPAY_KEY_SECRET is used here ONLY on the server side to build
 * this client and to verify signatures (see utils/razorpaySignature.js).
 * It is never sent to the frontend — see payment.controller.js, which
 * only ever returns RAZORPAY_KEY_ID (the public key) in API responses.
 */
let client = null;

export function getRazorpayClient() {
  if (client) return client;

  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;

  if (!key_id || !key_secret) {
    return null;
  }

  client = new Razorpay({ key_id, key_secret });
  return client;
}

export function isRazorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export default getRazorpayClient;
