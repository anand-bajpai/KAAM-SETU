import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import * as serviceService from "../../services/serviceService";

/**
 * PHASE 9A — admin service + category catalog management, shared by
 * AdminDashboard and SuperAdminDashboard (same reuse pattern as
 * WorkerManagementPanel/BookingManagementPanel).
 *
 * Backend is the real authorization layer (the /admin/categories and
 * /admin/services routes already enforce role + manage_categories /
 * manage_services permission) — this component just hides the tab
 * content when the current admin visibly lacks the permission, so we
 * don't render forms the API would reject anyway.
 */

const TABS = [
  { key: "categories", label: "Categories" },
  { key: "services", label: "Services" },
];

const EMPTY_CATEGORY_FORM = { name: "", description: "", icon: "" };
const EMPTY_SERVICE_FORM = { name: "", description: "", category: "", basePrice: "" };

function StatusBadge({ isActive }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        isActive ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-600"
      }`}
    >
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

function AdminServiceManagement() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageCategories = isSuperAdmin || permissions.includes("manage_categories");
  const canManageServices = isSuperAdmin || permissions.includes("manage_services");

  const [tab, setTab] = useState("categories");
  const [search, setSearch] = useState("");

  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [editingCategoryId, setEditingCategoryId] = useState(null);

  const [serviceForm, setServiceForm] = useState(EMPTY_SERVICE_FORM);
  const [editingServiceId, setEditingServiceId] = useState(null);

  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actioningId, setActioningId] = useState(null);

  const canSeeThisTab = tab === "categories" ? canManageCategories : canManageServices;

  const loadCategories = async () => {
    const { categories: list } = await serviceService.getCategoriesAdmin({ search: search.trim() || undefined });
    setCategories(list || []);
  };

  const loadServices = async () => {
    const { services: list } = await serviceService.getServicesAdmin({ search: search.trim() || undefined });
    setServices(list || []);
  };

  const loadActiveTab = async () => {
    setLoading(true);
    setLoadError("");
    try {
      if (tab === "categories" && canManageCategories) await loadCategories();
      if (tab === "services" && canManageServices) await loadServices();
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActiveTab();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, canManageCategories, canManageServices]);

  // Categories are also needed on the Services tab (to populate the
  // category <select> and to display each service's category name),
  // regardless of which tab is currently active.
  useEffect(() => {
    if (canManageCategories && categories.length === 0) {
      loadCategories().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageCategories]);

  const activeCategories = useMemo(() => categories.filter((c) => c.isActive), [categories]);

  const resetForms = () => {
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setEditingCategoryId(null);
    setServiceForm(EMPTY_SERVICE_FORM);
    setEditingServiceId(null);
    setFormError("");
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadActiveTab();
  };

  // -------------------- Categories --------------------

  const startEditCategory = (category) => {
    setEditingCategoryId(category._id);
    setCategoryForm({
      name: category.name,
      description: category.description || "",
      icon: category.icon || "",
    });
    setFormError("");
  };

  const submitCategory = async (e) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      if (editingCategoryId) {
        const { category } = await serviceService.updateCategory(editingCategoryId, categoryForm);
        setCategories((prev) => prev.map((c) => (c._id === category._id ? category : c)));
      } else {
        const { category } = await serviceService.createCategory(categoryForm);
        setCategories((prev) => [...prev, category]);
      }
      resetForms();
    } catch (err) {
      setFormError(err?.response?.data?.message || "Could not save category.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCategory = async (category) => {
    setActioningId(category._id);
    try {
      const { category: updated } = await serviceService.toggleCategoryStatus(category._id, !category.isActive);
      setCategories((prev) => prev.map((c) => (c._id === updated._id ? updated : c)));
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not update category status.");
    } finally {
      setActioningId(null);
    }
  };

  // -------------------- Services --------------------

  const startEditService = (service) => {
    setEditingServiceId(service._id);
    setServiceForm({
      name: service.name,
      description: service.description || "",
      category: service.category?._id || service.category || "",
      basePrice: String(service.basePrice ?? ""),
    });
    setFormError("");
  };

  const submitService = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!serviceForm.category) {
      setFormError("Pick a category.");
      return;
    }
    const basePrice = Number(serviceForm.basePrice);
    if (Number.isNaN(basePrice) || basePrice < 0) {
      setFormError("Base price must be a number >= 0.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = { ...serviceForm, basePrice };
      if (editingServiceId) {
        const { service } = await serviceService.updateService(editingServiceId, payload);
        setServices((prev) => prev.map((s) => (s._id === service._id ? service : s)));
      } else {
        const { service } = await serviceService.createService(payload);
        setServices((prev) => [...prev, service]);
      }
      resetForms();
    } catch (err) {
      setFormError(err?.response?.data?.message || "Could not save service.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleService = async (service) => {
    setActioningId(service._id);
    try {
      const { service: updated } = await serviceService.toggleServiceStatus(service._id, !service.isActive);
      setServices((prev) => prev.map((s) => (s._id === updated._id ? updated : s)));
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not update service status.");
    } finally {
      setActioningId(null);
    }
  };

  if (!canManageCategories && !canManageServices) {
    return (
      <p className="text-sm text-slate-500">
        You don't have the "manage_categories" or "manage_services" permission, so there's nothing to
        manage here.
      </p>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              resetForms();
            }}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
              tab === key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!canSeeThisTab ? (
        <p className="text-sm text-slate-500">
          You don't have the "{tab === "categories" ? "manage_categories" : "manage_services"}" permission.
        </p>
      ) : (
        <>
          <form onSubmit={handleSearchSubmit} className="mb-4 flex max-w-sm gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${tab}…`}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
            />
            <button
              type="submit"
              className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Search
            </button>
          </form>

          {loadError && <p className="mb-4 text-sm text-red-600">{loadError}</p>}

          {tab === "categories" && (
            <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Name</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Slug</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Status</th>
                      <th className="px-4 py-2 text-right font-medium text-slate-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          Loading…
                        </td>
                      </tr>
                    ) : categories.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          No categories yet.
                        </td>
                      </tr>
                    ) : (
                      categories.map((category) => (
                        <tr key={category._id}>
                          <td className="px-4 py-2 font-medium text-slate-900">{category.name}</td>
                          <td className="px-4 py-2 text-slate-500">{category.slug}</td>
                          <td className="px-4 py-2">
                            <StatusBadge isActive={category.isActive} />
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => startEditCategory(category)}
                              className="mr-3 text-sm font-medium text-slate-600 hover:text-slate-900"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={actioningId === category._id}
                              onClick={() => toggleCategory(category)}
                              className={`text-sm font-medium disabled:opacity-60 ${
                                category.isActive ? "text-red-600 hover:text-red-700" : "text-green-600 hover:text-green-700"
                              }`}
                            >
                              {category.isActive ? "Deactivate" : "Activate"}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <form onSubmit={submitCategory} className="h-fit space-y-3 rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingCategoryId ? "Edit category" : "New category"}
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
                  <input
                    required
                    value={categoryForm.name}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
                  <textarea
                    rows={3}
                    value={categoryForm.description}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Icon (optional)</label>
                  <input
                    value={categoryForm.icon}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, icon: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                {formError && <p className="text-sm text-red-600">{formError}</p>}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? "Saving…" : editingCategoryId ? "Save changes" : "Create category"}
                  </button>
                  {editingCategoryId && (
                    <button
                      type="button"
                      onClick={resetForms}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {tab === "services" && (
            <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Name</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Category</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Base price</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Status</th>
                      <th className="px-4 py-2 text-right font-medium text-slate-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                          Loading…
                        </td>
                      </tr>
                    ) : services.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                          No services yet.
                        </td>
                      </tr>
                    ) : (
                      services.map((service) => (
                        <tr key={service._id}>
                          <td className="px-4 py-2 font-medium text-slate-900">{service.name}</td>
                          <td className="px-4 py-2 text-slate-500">{service.category?.name || "—"}</td>
                          <td className="px-4 py-2 text-slate-500">₹{service.basePrice}</td>
                          <td className="px-4 py-2">
                            <StatusBadge isActive={service.isActive} />
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => startEditService(service)}
                              className="mr-3 text-sm font-medium text-slate-600 hover:text-slate-900"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={actioningId === service._id}
                              onClick={() => toggleService(service)}
                              className={`text-sm font-medium disabled:opacity-60 ${
                                service.isActive ? "text-red-600 hover:text-red-700" : "text-green-600 hover:text-green-700"
                              }`}
                            >
                              {service.isActive ? "Deactivate" : "Activate"}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <form onSubmit={submitService} className="h-fit space-y-3 rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingServiceId ? "Edit service" : "New service"}
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
                  <input
                    required
                    value={serviceForm.name}
                    onChange={(e) => setServiceForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
                  <select
                    required
                    value={serviceForm.category}
                    onChange={(e) => setServiceForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  >
                    <option value="">Select a category…</option>
                    {(categories.length ? categories : activeCategories).map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                        {!c.isActive ? " (inactive)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Base price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={serviceForm.basePrice}
                    onChange={(e) => setServiceForm((f) => ({ ...f, basePrice: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
                  <textarea
                    rows={3}
                    value={serviceForm.description}
                    onChange={(e) => setServiceForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                {formError && <p className="text-sm text-red-600">{formError}</p>}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {submitting ? "Saving…" : editingServiceId ? "Save changes" : "Create service"}
                  </button>
                  {editingServiceId && (
                    <button
                      type="button"
                      onClick={resetForms}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default AdminServiceManagement;
