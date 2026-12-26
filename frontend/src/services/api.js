import axios from "axios";
import { getAccessToken, setAccessToken, emitSessionExpired } from "./tokenStore";

/**
 * Centralized Axios instance. All future API modules (auth, bookings,
 * workers, etc.) should import this instance rather than creating
 * their own, so interceptors/auth headers stay consistent.
 */
// VITE_API_BASE_URL is the documented variable (see .env.example and
// socketService.js). VITE_API_URL is still honoured as a legacy alias so
// existing deployments that set it keep working.
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000/api/v1";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true, // sends the httpOnly refresh cookie to /auth/*
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Separate instance (no interceptors) so a failing refresh can never recurse.
const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: { "X-Requested-With": "XMLHttpRequest" },
});

let refreshInFlight = null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Exchanges the refresh cookie for a new access token. Single-flight: any
 * number of concurrent 401s share one request. Resolves { token, user };
 * rejects when the session is definitively gone.
 */
export function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const { data } = await refreshClient.post("/auth/refresh");
          setAccessToken(data.token);
          return data;
        } catch (error) {
          // Another tab rotated the cookie a moment ago — retry once with the new one.
          if (attempt === 0 && error?.response?.data?.code === "REFRESH_IN_PROGRESS") {
            await sleep(700);
            continue;
          }
          throw error;
        }
      }
      throw new Error("Session refresh failed");
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

// Endpoints where a 401 means "wrong credentials/session", not "token expired".
const NO_REFRESH_PATHS = ["/auth/google", "/auth/otp/google", "/auth/otp/phone", "/auth/otp/resend", "/auth/otp/verify", "/auth/login", "/auth/register", "/auth/register-worker", "/auth/refresh", "/auth/logout", "/auth/forgot-password", "/auth/reset-password", "/auth/verify-email", "/auth/resend-verification"];

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const status = error?.response?.status;
    if (
      status === 401 &&
      original &&
      !original._retried &&
      getAccessToken() &&
      !NO_REFRESH_PATHS.includes((original.url || "").split("?")[0])
    ) {
      original._retried = true;
      try {
        await refreshSession();
        return apiClient(original); // re-sent with the new bearer token
      } catch (refreshError) {
        if ([401, 403].includes(refreshError?.response?.status) && refreshError.response.data?.code !== "REFRESH_IN_PROGRESS") {
          setAccessToken(null);
          emitSessionExpired();
        } else {
          return Promise.reject(refreshError);
        }
      }
    }

    // Centralized error logging hook — extend with toast/analytics later.
    if (import.meta.env.DEV) {
      console.error("[API Error]", error?.response?.data || error.message);
    }
    return Promise.reject(error);
  }
);

export default apiClient;
