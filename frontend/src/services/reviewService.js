import apiClient from "./api";

/**
 * All review calls go through the shared apiClient instance (see
 * services/api.js for the JWT-attaching interceptor) — no separate
 * Axios instance for reviews.
 */

export const createReview = async ({ bookingId, rating, comment }) => {
  const { data } = await apiClient.post("/reviews", { bookingId, rating, comment });
  return data;
};

export const updateReview = async (reviewId, { rating, comment }) => {
  const { data } = await apiClient.patch(`/reviews/${reviewId}`, { rating, comment });
  return data;
};

export const getWorkerReviews = async (workerId, { page = 1, limit = 10, sort = "newest" } = {}) => {
  const { data } = await apiClient.get(`/reviews/worker/${workerId}`, { params: { page, limit, sort } });
  return data;
};

export const getWorkerRatingSummary = async (workerId) => {
  const { data } = await apiClient.get(`/reviews/worker/${workerId}/summary`);
  return data;
};

export const getMyReviews = async ({ page = 1, limit = 10 } = {}) => {
  const { data } = await apiClient.get("/reviews/me", { params: { page, limit } });
  return data;
};

// Legacy alias — existing components (MyBookingsPanel) call this name;
// backend serves it from the same "/reviews/me" handler.
export const listMyReviews = async () => {
  const { data } = await apiClient.get("/reviews/my");
  return data;
};

export const listWorkerReviews = async (workerId) => {
  const { data } = await apiClient.get(`/reviews/worker/${workerId}`);
  return data;
};

export const moderateReview = async (reviewId, action) => {
  const { data } = await apiClient.patch(`/reviews/${reviewId}/moderate`, { action });
  return data;
};

/** Latest written reviews across all workers (public). */
export const getRecentReviews = async ({ limit = 5 } = {}) => {
  const { data } = await apiClient.get("/reviews/recent", { params: { limit } });
  return data;
};
