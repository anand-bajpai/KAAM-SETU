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

// ---- Verification documents (worker self-service) ----

/** Which verification document types this worker has uploaded. */
export const listMyDocuments = async () => {
  const { data } = await apiClient.get("/workers/me/documents");
  return data;
};

/**
 * Uploads (or replaces) one verification document. `docType` is one of
 * aadhaar | pan | certificate; the file is an image or PDF up to 5MB.
 */
export const uploadMyDocument = async (docType, file, onUploadProgress) => {
  const formData = new FormData();
  formData.append("docType", docType);
  formData.append("document", file);
  const { data } = await apiClient.post("/workers/me/documents", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
    onUploadProgress,
  });
  return data;
};
