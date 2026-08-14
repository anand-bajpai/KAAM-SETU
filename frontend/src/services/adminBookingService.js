import apiClient from "./api";

/**
 * PHASE 9B — admin booking operations + worker reassignment. Reuses
 * the shared `apiClient` instance (see services/api.js) — no separate
 * Axios instance, same convention as services/bookingService.js.
 */

export const getAdminBookings = async (params) => {
  const { data } = await apiClient.get("/admin/bookings", { params });
  return data;
};

export const getAdminBooking = async (bookingId) => {
  const { data } = await apiClient.get(`/admin/bookings/${bookingId}`);
  return data;
};

export const getMatchingWorkers = async (bookingId, limit) => {
  const { data } = await apiClient.get(`/admin/bookings/${bookingId}/matching-workers`, {
    params: limit ? { limit } : {},
  });
  return data;
};

export const assignWorker = async (bookingId, workerId) => {
  const { data } = await apiClient.patch(`/admin/bookings/${bookingId}/assign-worker`, { workerId });
  return data;
};

// Same endpoint as assignWorker — the backend treats a worker change on
// a booking that already has one as a reassignment automatically (see
// backend/src/services/adminBooking.service.js#assignWorkerToBooking).
// Kept as a separate named export so callers can express intent
// (matches spec section 30's function list) without a second API call.
export const reassignWorker = assignWorker;

export const cancelBooking = async (bookingId, reason) => {
  const { data } = await apiClient.patch(`/admin/bookings/${bookingId}/cancel`, reason ? { reason } : {});
  return data;
};
