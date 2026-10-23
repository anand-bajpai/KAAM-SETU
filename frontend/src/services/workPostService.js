import apiClient from "./api";

/** Work posts: worker posting, customer viewing, admin review. */

export const createWorkPost = async (formData, onUploadProgress) => {
  const { data } = await apiClient.post("/work-posts", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 180000,
    onUploadProgress,
  });
  return data;
};

export const listMyWorkPosts = async () => {
  const { data } = await apiClient.get("/work-posts/mine");
  return data;
};

export const deleteWorkPost = async (id) => {
  const { data } = await apiClient.delete(`/work-posts/${id}`);
  return data;
};

export const listWorkerWorkPosts = async (workerId) => {
  const { data } = await apiClient.get(`/work-posts/worker/${workerId}`);
  return data;
};

/** The customer feed. Pass the previous page's `nextCursor` as `before` to load more. */
export const listWorkPostFeed = async ({ city = "", before = "", limit = 10 } = {}) => {
  const params = { limit };
  if (city) params.city = city;
  if (before) params.before = before;
  const { data } = await apiClient.get("/work-posts/feed", { params });
  return data;
};

export const listPendingWorkPosts = async () => {
  const { data } = await apiClient.get("/work-posts/pending");
  return data;
};

export const approveWorkPost = async (id) => {
  const { data } = await apiClient.patch(`/work-posts/${id}/approve`);
  return data;
};

export const rejectWorkPost = async (id, reason) => {
  const { data } = await apiClient.patch(`/work-posts/${id}/reject`, { reason });
  return data;
};
