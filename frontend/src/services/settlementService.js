import apiClient from "./api";

/**
 * All settlement calls go through the shared `apiClient` instance so
 * the JWT-attaching interceptor stays centralized (see services/api.js).
 * Mirrors the structure of earningsService.js / paymentService.js.
 *
 * Admin / super_admin only — the backend enforces role + permission +
 * city scope; this module never computes or sends a settlement amount,
 * it's always derived server-side from Payment.commissionAmount.
 */

// ---- Admin / super_admin ----

export const settleCommission = async (paymentId, { notes, reference } = {}) => {
  const { data } = await apiClient.post(`/settlements/commission/${paymentId}`, { notes, reference });
  return data;
};

// params: { page, limit, status, from, to }
export const getSettlementHistory = async (params = {}) => {
  const { data } = await apiClient.get("/settlements/commission", { params });
  return data;
};

// params: { page, limit }
export const getDueCommissions = async (params = {}) => {
  const { data } = await apiClient.get("/settlements/commission/due", { params });
  return data;
};
