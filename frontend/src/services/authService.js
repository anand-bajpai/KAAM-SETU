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

/**
 * PHASE 14F — accepts either `identifier` (email or phone, from the
 * new Login.jsx toggle) or the original `{ email, password }` shape,
 * so any existing caller keeps working unchanged. The backend
 * decides email vs phone itself (looksLikeEmail) — nothing here
 * needs to know which one the person typed.
 */
export const login = async ({ identifier, email, phone, password }) => {
  const { data } = await apiClient.post("/auth/login", {
    identifier: identifier || email || phone,
    password,
  });
  return data;
};

/** Google sign-in / sign-up. `credential` is the Google ID token. */
export const googleLogin = async (credential) => {
  const { data } = await apiClient.post("/auth/google", { credential });
  return data;
};

export const getMe = async () => {
  const { data } = await apiClient.get("/auth/me");
  return data;
};

// ============================================================
// PHASE 14F — self-service profile management
// ============================================================

export const updateProfile = async ({ name, phone, email }) => {
  const { data } = await apiClient.patch("/auth/profile", { name, phone, email });
  return data;
};

// ============================================================
// OTP LOGIN — mobile customers (no password)
// ============================================================

/** Texts a 6-digit code to a mobile number. Returns { challengeId, maskedTarget, resendInSeconds }. */
export const requestPhoneOtp = async (phone) => {
  const { data } = await apiClient.post("/auth/otp/phone", { phone });
  return data;
};

/** Google confirmed the Gmail address; a code is emailed to it. Same return shape as requestPhoneOtp. */
export const requestGoogleOtp = async (credential) => {
  // Google's token check and the code email can be slow on mobile networks; give them longer than the default.
  const { data } = await apiClient.post("/auth/otp/google", { credential }, { timeout: 30000 });
  return data;
};

/** Sends a new code for the same challenge (after the cooldown). */
export const resendLoginOtp = async (challengeId) => {
  const { data } = await apiClient.post("/auth/otp/resend", { challengeId });
  return data;
};

/** Checks the code. On success returns { token, user } like login does. */
export const verifyLoginOtp = async (challengeId, code) => {
  const { data } = await apiClient.post("/auth/otp/verify", { challengeId, code });
  return data;
};

export const uploadProfilePhoto = async (file, onUploadProgress) => {
  const formData = new FormData();
  formData.append("photo", file);
  const { data } = await apiClient.post("/auth/profile/photo", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
    onUploadProgress,
  });
  return data;
};

export const removeProfilePhoto = async () => {
  const { data } = await apiClient.delete("/auth/profile/photo");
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

// ---- Sessions ----

// Best effort: the server revokes this device's refresh session and clears the cookie.
export const logoutSession = async () => {
  const { data } = await apiClient.post("/auth/logout");
  return data;
};

export const logoutAllDevices = async () => {
  const { data } = await apiClient.post("/auth/logout-all");
  return data;
};
