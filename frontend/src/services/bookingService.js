import apiClient from "./api";

/**
 * All booking calls go through the shared `apiClient` instance so the
 * JWT-attaching interceptor stays centralized (see services/api.js).
 */

// ---- Customer (user) ----

export const createBooking = async (payload) => {
  const { data } = await apiClient.post("/bookings", payload);
  return data;
};

export const listEligibleWorkers = async ({ category, city }) => {
  const { data } = await apiClient.get("/bookings/eligible-workers", { params: { category, city } });
  return data;
};

export const listMyBookings = async () => {
  const { data } = await apiClient.get("/bookings/my");
  return data;
};

export const cancelBooking = async (id, reason) => {
  const { data } = await apiClient.patch(`/bookings/${id}/cancel`, { reason });
  return data;
};

// ---- Worker ----

export const listAssignedBookings = async (status) => {
  const { data } = await apiClient.get("/bookings/assigned", { params: status ? { status } : {} });
  return data;
};

export const acceptBooking = async (id) => {
  const { data } = await apiClient.patch(`/bookings/${id}/accept`);
  return data;
};

export const rejectBooking = async (id, reason) => {
  const { data } = await apiClient.patch(`/bookings/${id}/reject`, { reason });
  return data;
};

export const startBooking = async (id) => {
  const { data } = await apiClient.patch(`/bookings/${id}/start`);
  return data;
};

export const completeBooking = async (id, price) => {
  const { data } = await apiClient.patch(`/bookings/${id}/complete`, price !== undefined ? { price } : {});
  return data;
};

// ---- Shared ----

export const getBookingById = async (id) => {
  const { data } = await apiClient.get(`/bookings/${id}`);
  return data;
};

// ---- Admin / super_admin ----

export const listAllBookings = async (params) => {
  const { data } = await apiClient.get("/bookings", { params });
  return data;
};

export const getBookingStats = async () => {
  const { data } = await apiClient.get("/bookings/stats");
  return data;
};
