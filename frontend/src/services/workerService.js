import apiClient from "./api";

/**
 * PHASE 8 — worker discovery calls. Reuses the shared `apiClient`
 * instance (see services/api.js) — no separate Axios instance.
 */

export const searchWorkers = async (params) => {
  const { data } = await apiClient.get("/workers/search", { params });
  return data;
};

export const getMatchingWorkers = async (params) => {
  const { data } = await apiClient.get("/workers/match", { params });
  return data;
};

export const getWorkerProfile = async (workerId) => {
  const { data } = await apiClient.get(`/workers/profile/${workerId}`);
  return data;
};

// ---- Admin ----

export const getBookingMatchingWorkers = async (bookingId, params) => {
  const { data } = await apiClient.get(`/admin/bookings/${bookingId}/matching-workers`, { params });
  return data;
};
