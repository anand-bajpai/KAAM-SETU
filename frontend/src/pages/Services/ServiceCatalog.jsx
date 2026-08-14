import { useEffect, useMemo, useState } from "react";
import Container from "../../components/common/Container";
import * as serviceService from "../../services/serviceService";

/**
 * PHASE 9A — public "user service list" (spec section 12/13).
 *
 * Deliberately a NEW, standalone page rather than a rewrite of
 * BookingCreateForm.jsx / WorkerSearch.jsx's category dropdown. Those
 * two are wired to the pre-existing STRING-based category system
 * (Booking.category, workerProfile.categories — see the compatibility
 * note in models/Category.js) and driving them from this new
 * ObjectId-referenced catalog is a booking-flow change, which PHASE 9A
 * explicitly excludes ("DO NOT IMPLEMENT: Booking operations").
 *
 * This page only ever reads from the public, active-only endpoints
 * (GET /categories, GET /services) — nothing here is hardcoded, and a
 * deactivated service/category disappears from this list immediately.
 */
function ServiceCatalog() {
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [activeCategory, setActiveCategory] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCategories = async () => {
    const { categories: list } = await serviceService.getCategories();
    setCategories(list || []);
  };

  const loadServices = async () => {
    setLoading(true);
    setError("");
    try {
      const { services: list } = await serviceService.getServices({
        search: search.trim() || undefined,
        category: activeCategory || undefined,
      });
      setServices(list || []);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load services.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories().catch(() => {});
  }, []);

  useEffect(() => {
    loadServices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadServices();
  };

  const groupedByCategory = useMemo(() => {
    if (activeCategory) return null; // already filtered server-side
    const groups = new Map();
    for (const service of services) {
      const key = service.category?.name || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(service);
    }
    return groups;
  }, [services, activeCategory]);

  return (
    <Container className="py-16">
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Services</h1>
      <p className="mb-8 text-sm text-slate-500">
        Browse every active service we currently offer, organized by category.
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveCategory("")}
          className={`rounded-full border px-3 py-1 text-sm transition ${
            !activeCategory
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 text-slate-600 hover:border-slate-400"
          }`}
        >
          All
        </button>
        {categories.map((c) => (
          <button
            key={c._id}
            type="button"
            onClick={() => setActiveCategory(c._id)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              activeCategory === c._id
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      <form onSubmit={handleSearchSubmit} className="mb-8 flex max-w-sm gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search services…"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
        />
        <button
          type="submit"
          className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Search
        </button>
      </form>

      {error && <p className="mb-6 text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : services.length === 0 ? (
        <p className="text-sm text-slate-400">No services found.</p>
      ) : groupedByCategory ? (
        Array.from(groupedByCategory.entries()).map(([categoryName, items]) => (
          <div key={categoryName} className="mb-10">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">{categoryName}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((service) => (
                <ServiceCard key={service._id} service={service} />
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => (
            <ServiceCard key={service._id} service={service} />
          ))}
        </div>
      )}
    </Container>
  );
}

function ServiceCard({ service }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <h3 className="font-medium text-slate-900">{service.name}</h3>
      {service.description && <p className="mt-1 text-sm text-slate-500">{service.description}</p>}
      <p className="mt-3 text-sm font-semibold text-slate-900">Starting at ₹{service.basePrice}</p>
    </div>
  );
}

export default ServiceCatalog;
