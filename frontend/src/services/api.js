import axios from "axios";

/**
 * Centralized Axios instance. All future API modules (auth, bookings,
 * workers, etc.) should import this instance rather than creating
 * their own, so interceptors/auth headers stay consistent.
 */
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1",
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("kaamsetu_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Centralized error logging hook — extend with toast/analytics later.
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.error("[API Error]", error?.response?.data || error.message);
    }
    return Promise.reject(error);
  }
);

export default apiClient;
