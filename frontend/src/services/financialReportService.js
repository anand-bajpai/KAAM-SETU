import apiClient from "./api";

/**
 * Admin / super_admin only — the backend enforces role + permission +
 * city scope for every one of these; this module never computes any
 * financial figure client-side, it only ever displays what the API
 * returns (spec sections 6, 29, 37).
 *
 * All calls go through the shared `apiClient` instance (see
 * services/api.js) — no separate Axios instance.
 */

// params: { from, to }
export const getFinancialOverview = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/overview", { params });
  return data;
};

// params: { groupBy, from, to }
export const getRevenueTrend = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/revenue-trend", { params });
  return data;
};

// params: { from, to }
export const getRevenueByCity = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/by-city", { params });
  return data;
};

// params: { from, to }
export const getRevenueByCategory = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/by-category", { params });
  return data;
};

// params: { page, limit, search, city, category }
export const getWorkerFinancialSummary = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/workers", { params });
  return data;
};

// params: { from, to }
export const getPaymentMethodSummary = async (params = {}) => {
  const { data } = await apiClient.get("/admin/financial/payment-methods", { params });
  return data;
};
