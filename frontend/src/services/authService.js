import apiClient from "./api";

/**
 * All auth calls go through the shared `apiClient` instance (see
 * services/api.js) so the JWT-attaching interceptor stays centralized.
 * Nothing here talks to axios/fetch directly outside that instance.
 */

export const registerUser = async ({ name, email, phone, password }) => {
  const { data } = await apiClient.post("/auth/register", { name, email, phone, password });
  return data;
};

export const registerWorker = async (payload) => {
  const { data } = await apiClient.post("/auth/register-worker", payload);
  return data;
};

export const login = async ({ email, password }) => {
  const { data } = await apiClient.post("/auth/login", { email, password });
  return data;
};

export const getMe = async () => {
  const { data } = await apiClient.get("/auth/me");
  return data;
};

export const createStaff = async (payload) => {
  const { data } = await apiClient.post("/auth/staff", payload);
  return data;
};

// ============================================================
// PHASE 10B — email verification / password reset
// ============================================================

export const verifyEmail = async ({ email, otp }) => {
  const { data } = await apiClient.post("/auth/verify-email", { email, otp });
  return data;
};

export const resendVerification = async ({ email }) => {
  const { data } = await apiClient.post("/auth/resend-verification", { email });
  return data;
};

export const forgotPassword = async ({ email }) => {
  const { data } = await apiClient.post("/auth/forgot-password", { email });
  return data;
};

export const resetPassword = async ({ token, password, confirmPassword }) => {
  const { data } = await apiClient.post("/auth/reset-password", { token, password, confirmPassword });
  return data;
};

export const changePassword = async ({ currentPassword, newPassword, confirmPassword }) => {
  const { data } = await apiClient.post("/auth/change-password", {
    currentPassword,
    newPassword,
    confirmPassword,
  });
  return data;
};
