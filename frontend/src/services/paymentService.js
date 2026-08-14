import apiClient from "./api";

/**
 * All payment calls go through the shared `apiClient` instance so the
 * JWT-attaching interceptor stays centralized (see services/api.js).
 * Mirrors the structure of bookingService.js / notificationService.js.
 */

// ---- Customer (user) ----

// paymentMethod: "cash" | "online". For cash, the response is just the
// created Payment. For online, the response also includes `order`
// (Razorpay order id/amount/currency + public key) to hand to Checkout.
export const createPayment = async ({ bookingId, paymentMethod }) => {
  const { data } = await apiClient.post("/payments/create-order", { bookingId, paymentMethod });
  return data;
};

export const verifyPayment = async ({ paymentId, razorpay_order_id, razorpay_payment_id, razorpay_signature }) => {
  const { data } = await apiClient.post("/payments/verify", {
    paymentId,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  });
  return data;
};

// ---- Worker ----

export const markCashCollected = async (paymentId) => {
  const { data } = await apiClient.patch(`/payments/${paymentId}/cash-collected`);
  return data;
};

// ---- Shared ----

// Role-aware server-side: returns the caller's own payments whether
// they're a customer or a worker (see payment.controller.js listMyPayments).
export const listMyPayments = async () => {
  const { data } = await apiClient.get("/payments/my");
  return data;
};

export const getPaymentById = async (id) => {
  const { data } = await apiClient.get(`/payments/${id}`);
  return data;
};

export const getPaymentsForBooking = async (bookingId) => {
  const { data } = await apiClient.get(`/payments/booking/${bookingId}`);
  return data;
};
