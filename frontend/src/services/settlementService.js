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

// ---- Worker payouts (online earnings owed to workers) ----

// params: { page, limit }
export const getWorkerBalances = async (params = {}) => {
  const { data } = await apiClient.get("/settlements/payouts/balances", { params });
  return data;
};

// params: { page, limit, status, from, to, worker }
export const getPayouts = async (params = {}) => {
  const { data } = await apiClient.get("/settlements/payouts", { params });
  return data;
};

// body: { workerId, adjustmentAmount?, adjustmentReason?, notes? } — the
// payout amount itself is always computed server-side.
export const createPayout = async (body) => {
  const { data } = await apiClient.post("/settlements/payouts", body);
  return data;
};

export const completePayout = async (id, { reference, notes } = {}) => {
  const { data } = await apiClient.patch(`/settlements/payouts/${id}/complete`, { reference, notes });
  return data;
};

export const cancelPayout = async (id, { reason } = {}) => {
  const { data } = await apiClient.patch(`/settlements/payouts/${id}/cancel`, { reason });
  return data;
};

// Downloads the CSV through the authenticated client (a plain <a href> would
// not carry the bearer token).
export const exportPayoutsCsv = async (params = {}) => {
  const response = await apiClient.get("/settlements/payouts/export", { params, responseType: "blob" });
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = `worker-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};
