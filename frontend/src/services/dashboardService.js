import apiClient from "./api";

/**
 * PHASE 9D — admin/super_admin operational dashboard + analytics.
 *
 * Admin / super_admin only — the backend enforces role + the
 * "view_dashboard" permission + admin city scope for every one of
 * these; this module never computes any figure client-side, it only
 * ever displays what the API returns (same convention as
 * services/financialReportService.js).
 *
 * Both admin and super_admin call the SAME endpoints — the backend
 * decides city-scoped vs global behavior from req.user (see
 * backend/src/services/dashboard.service.js#getDashboardStats).
 *
 * All calls go through the shared `apiClient` instance (see
 * services/api.js) — no separate Axios instance.
 */

// GET /admin/dashboard — operational KPIs
export const getDashboardStats = async () => {
  const { data } = await apiClient.get("/admin/dashboard");
  return data;
};

// GET /admin/analytics — booking/service/worker/complaint/payment/
// commission analytics. params: { range: '7d' | '30d', from, to }
export const getDashboardAnalytics = async (params = {}) => {
  const { data } = await apiClient.get("/admin/analytics", { params });
  return data;
};
