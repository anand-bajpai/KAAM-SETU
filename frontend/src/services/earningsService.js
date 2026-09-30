import apiClient from "./api";

/**
 * All earnings calls go through the shared `apiClient` instance so the
 * JWT-attaching interceptor stays centralized (see services/api.js).
 * Mirrors the structure of paymentService.js / bookingService.js.
 *
 * Worker-only endpoints — the backend always scopes to the logged-in
 * worker (req.user._id); no workerId is ever sent from here.
 */

export const getMyEarnings = async () => {
  const { data } = await apiClient.get("/earnings/me");
  return data;
};

// params: { page, limit, from, to, paymentMethod }
export const getMyEarningsHistory = async (params = {}) => {
  const { data } = await apiClient.get("/earnings/history", { params });
  return data;
};

// Worker's payable balance: available / pending / settled / commission.
export const getMyBalance = async () => {
  const { data } = await apiClient.get("/earnings/balance");
  return data;
};

// params: { page, limit, status, from, to }
export const getMyPayouts = async (params = {}) => {
  const { data } = await apiClient.get("/earnings/payouts", { params });
  return data;
};
