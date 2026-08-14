import apiClient from "./api";

/**
 * All notification calls go through the shared apiClient instance, so
 * the JWT-attaching interceptor stays centralized (see services/api.js).
 * Every endpoint here is scoped server-side to the caller's own
 * notifications — there is no way to pass another user's id.
 */

export const listNotifications = async ({ page = 1, limit = 20, unreadOnly = false } = {}) => {
  const { data } = await apiClient.get("/notifications", { params: { page, limit, unreadOnly } });
  return data;
};

export const listUnreadNotifications = async () => {
  const { data } = await apiClient.get("/notifications/unread");
  return data;
};

export const getUnreadCount = async () => {
  const { data } = await apiClient.get("/notifications/unread-count");
  return data;
};

export const markNotificationRead = async (id) => {
  const { data } = await apiClient.patch(`/notifications/${id}/read`);
  return data;
};

export const markAllNotificationsRead = async () => {
  const { data } = await apiClient.patch("/notifications/read-all");
  return data;
};
