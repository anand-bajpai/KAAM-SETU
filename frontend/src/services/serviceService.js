import apiClient from "./api";

/**
 * PHASE 9A — services + categories. All calls go through the shared
 * apiClient instance (see services/api.js for the JWT-attaching
 * interceptor) — no separate Axios instance, same convention as every
 * other *Service.js module in this folder (reviewService.js, etc).
 *
 * Public functions (getCategories/getCategory/getServices/getService)
 * hit the public "/categories" and "/services" routes, which only ever
 * return active rows. Admin functions hit "/admin/categories" and
 * "/admin/services", which require an admin/super_admin session with
 * the relevant permission and include inactive rows.
 */

// ------------------------------------------------------------
// PUBLIC — categories
// ------------------------------------------------------------

export const getCategories = async ({ search } = {}) => {
  const { data } = await apiClient.get("/categories", { params: { search } });
  return data;
};

export const getCategory = async (categoryId) => {
  const { data } = await apiClient.get(`/categories/${categoryId}`);
  return data;
};

// ------------------------------------------------------------
// PUBLIC — services
// ------------------------------------------------------------

export const getServices = async ({ search, category } = {}) => {
  const { data } = await apiClient.get("/services", { params: { search, category } });
  return data;
};

export const getService = async (serviceId) => {
  const { data } = await apiClient.get(`/services/${serviceId}`);
  return data;
};

// ------------------------------------------------------------
// ADMIN — categories
// ------------------------------------------------------------

export const getCategoriesAdmin = async ({ search, isActive } = {}) => {
  const { data } = await apiClient.get("/admin/categories", { params: { search, isActive } });
  return data;
};

export const createCategory = async ({ name, description, icon }) => {
  const { data } = await apiClient.post("/admin/categories", { name, description, icon });
  return data;
};

export const updateCategory = async (categoryId, { name, description, icon }) => {
  const { data } = await apiClient.patch(`/admin/categories/${categoryId}`, { name, description, icon });
  return data;
};

export const toggleCategoryStatus = async (categoryId, isActive) => {
  const { data } = await apiClient.patch(`/admin/categories/${categoryId}/status`, { isActive });
  return data;
};

// ------------------------------------------------------------
// ADMIN — services
// ------------------------------------------------------------

export const getServicesAdmin = async ({ search, category, isActive } = {}) => {
  const { data } = await apiClient.get("/admin/services", { params: { search, category, isActive } });
  return data;
};

export const createService = async ({ name, description, category, basePrice }) => {
  const { data } = await apiClient.post("/admin/services", { name, description, category, basePrice });
  return data;
};

export const updateService = async (serviceId, { name, description, category, basePrice }) => {
  const { data } = await apiClient.patch(`/admin/services/${serviceId}`, {
    name,
    description,
    category,
    basePrice,
  });
  return data;
};

export const toggleServiceStatus = async (serviceId, isActive) => {
  const { data } = await apiClient.patch(`/admin/services/${serviceId}/status`, { isActive });
  return data;
};
