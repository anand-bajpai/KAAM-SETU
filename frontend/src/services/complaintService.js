import apiClient from "./api";

/**
 * PHASE 9C — complaint + dispute management. Reuses the shared
 * `apiClient` instance (see services/api.js) — no separate Axios
 * instance, same convention as services/adminBookingService.js.
 */

// ---- customer / worker ----

export const createComplaint = async ({ bookingId, subject, description, category }) => {
  const { data } = await apiClient.post("/complaints", { bookingId, subject, description, category });
  return data;
};

export const getMyComplaints = async (params) => {
  const { data } = await apiClient.get("/complaints/me", { params });
  return data;
};

export const getComplaint = async (complaintId) => {
  const { data } = await apiClient.get(`/complaints/${complaintId}`);
  return data;
};

// ---- admin ----

export const getAdminComplaints = async (params) => {
  const { data } = await apiClient.get("/admin/complaints", { params });
  return data;
};

export const getAdminComplaint = async (complaintId) => {
  const { data } = await apiClient.get(`/admin/complaints/${complaintId}`);
  return data;
};

export const assignComplaint = async (complaintId, adminId) => {
  const { data } = await apiClient.patch(`/admin/complaints/${complaintId}/assign`, { adminId });
  return data;
};

export const updateComplaintStatus = async (complaintId, status) => {
  const { data } = await apiClient.patch(`/admin/complaints/${complaintId}/status`, { status });
  return data;
};

export const updateComplaintPriority = async (complaintId, priority) => {
  const { data } = await apiClient.patch(`/admin/complaints/${complaintId}/priority`, { priority });
  return data;
};

export const resolveComplaint = async (complaintId, resolution) => {
  const { data } = await apiClient.patch(`/admin/complaints/${complaintId}/resolve`, { resolution });
  return data;
};
