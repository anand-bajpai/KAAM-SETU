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

// PHASE 14F — worker self-edit (categories, city, bio, skills,
// experience, address; name/phone also accepted, reusing the
// existing PATCH /workers/me endpoint rather than adding a second
// worker-profile-update path).
export const updateMyWorkerProfile = async (payload) => {
  const { data } = await apiClient.patch("/workers/me", payload);
  return data;
};

// ---- Admin ----

export const getBookingMatchingWorkers = async (bookingId, params) => {
  const { data } = await apiClient.get(`/admin/bookings/${bookingId}/matching-workers`, { params });
  return data;
};
