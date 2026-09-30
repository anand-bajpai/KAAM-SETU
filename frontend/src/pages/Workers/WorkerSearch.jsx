import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Container from "../../components/common/Container";
import WorkerCard from "../../components/workers/WorkerCard";
import WorkerProfilePanel from "../../components/workers/WorkerProfilePanel";
import { useBookableCategories } from "../../hooks/useBookableCategories";
import { useAuth } from "../../context/AuthContext";
import * as workerService from "../../services/workerService";

const SORT_OPTIONS = [
  { value: "", label: "Best match" },
  { value: "rating", label: "Highest rated" },
  { value: "distance", label: "Nearest" },
  { value: "jobs", label: "Most jobs done" },
  { value: "recent", label: "Newest" },
];

/**
 * PHASE 8 — customer-facing worker discovery page.
 *
 * Flow: select service -> enter/select location -> search -> filter ->
 * sort -> view profile -> select worker -> hand off to the existing
 * booking flow (BookingCreateForm) with the chosen worker preset.
 */
function WorkerSearch() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialQuery = (searchParams.get("q") || "").trim();
  const initialCity = (searchParams.get("city") || "").trim();
  const autoSearchHandled = useRef(!initialQuery && !initialCity);

  const BOOKABLE_CATEGORIES = useBookableCategories();
  const [category, setCategory] = useState(BOOKABLE_CATEGORIES[0]?.id || "");

  useEffect(() => {
    setCategory((c) => (BOOKABLE_CATEGORIES.some((x) => x.id === c) ? c : BOOKABLE_CATEGORIES[0]?.id || ""));
  }, [BOOKABLE_CATEGORIES]);
  const [city, setCity] = useState(initialCity);
  const [rating, setRating] = useState("");
  const [sort, setSort] = useState("");
  const [radius, setRadius] = useState("10");
  const [coords, setCoords] = useState(null); // { latitude, longitude } — only set on explicit opt-in
  const [locationStatus, setLocationStatus] = useState("idle"); // idle | locating | denied | granted

  const [page, setPage] = useState(1);
  const [workers, setWorkers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  const [profileWorkerId, setProfileWorkerId] = useState(null);

  const runSearch = async (pageToLoad = 1, overrides = {}) => {
    const activeCategory = overrides.category ?? category;
    const activeCity = overrides.city ?? city;
    setLoading(true);
    setError("");
    try {
      const params = { page: pageToLoad, limit: 12 };
      if (activeCategory) params.category = activeCategory;
      if (activeCity.trim()) params.city = activeCity.trim();
      if (rating) params.rating = rating;
      if (sort) params.sort = sort;
      if (coords) {
        params.latitude = coords.latitude;
        params.longitude = coords.longitude;
        if (radius) params.radius = radius;
      }

      const { workers: results, pagination: p } = await workerService.searchWorkers(params);
      setWorkers(results || []);
      setPagination(p || null);
      setPage(pageToLoad);
      setSearched(true);
    } catch (err) {
      setError(err?.response?.data?.message || "Something went wrong while searching. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Arriving from the homepage hero (?q=electrician&city=Noida): resolve the
  // free-text service to a category and run the search once. Re-runs on
  // category-list changes only until a match is found.
  useEffect(() => {
    if (autoSearchHandled.current) return;
    const needle = initialQuery.toLowerCase();
    const match = needle
      ? BOOKABLE_CATEGORIES.find(
          (c) =>
            c.id.toLowerCase() === needle ||
            c.name.toLowerCase() === needle ||
            c.name.toLowerCase().includes(needle) ||
            needle.includes(c.name.toLowerCase())
        )
      : BOOKABLE_CATEGORIES.find((c) => c.id === category);
    if (!match) return;
    autoSearchHandled.current = true;
    setCategory(match.id);
    runSearch(1, { category: match.id, city: initialCity });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [BOOKABLE_CATEGORIES]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!category) {
      setError("Please select a service category.");
      return;
    }
    runSearch(1);
  };

  // Geolocation is requested ONLY on explicit user action — never on
  // page load — and falls back to manual city/location on denial.
  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus("denied");
      setError("Your browser doesn't support geolocation — please enter a city instead.");
      return;
    }
    setLocationStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocationStatus("granted");
      },
      () => {
        setLocationStatus("denied");
        setCoords(null);
      }
    );
  };

  const clearLocation = () => {
    setCoords(null);
    setLocationStatus("idle");
  };

  useEffect(() => {
    // Re-run automatically once coordinates arrive from "Use my location",
    // so the user doesn't have to hit Search again after granting permission.
    if (coords) runSearch(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords]);

  const handleBook = (worker) => {
    if (!user || user.role !== "user") {
      navigate("/login");
      return;
    }
    navigate("/user/dashboard", {
      state: {
        presetWorkerId: worker.id,
        presetCategory: category,
        presetCity: worker.city || city,
      },
    });
  };

  return (
    <Container className="py-12">
      <h1 className="text-2xl font-bold text-slate-900">Find a worker</h1>
      <p className="mt-1 text-sm text-slate-500">
        Search verified, available workers by service and location.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Service</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          >
            {BOOKABLE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Noida"
            disabled={!!coords}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 disabled:bg-slate-50 disabled:text-slate-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Minimum rating</label>
          <select
            value={rating}
            onChange={(e) => setRating(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          >
            <option value="">Any</option>
            {[4.5, 4, 3.5, 3].map((r) => (
              <option key={r} value={r}>
                {r}+
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Sort by</label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          >
            {SORT_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-3">
          {!coords ? (
            <button
              type="button"
              onClick={useMyLocation}
              disabled={locationStatus === "locating"}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              {locationStatus === "locating" ? "Locating…" : "Use my location"}
            </button>
          ) : (
            <>
              <span className="text-sm text-green-700">Using your current location</span>
              <div className="flex items-center gap-1">
                <label className="text-sm text-slate-600">Radius (km)</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm outline-none focus:border-slate-500"
                />
              </div>
              <button type="button" onClick={clearLocation} className="text-sm text-slate-500 underline">
                Clear
              </button>
            </>
          )}
          {locationStatus === "denied" && (
            <span className="text-sm text-slate-500">Couldn't get your location — search by city instead.</span>
          )}

          <button
            type="submit"
            disabled={loading}
            className="ml-auto rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? "Searching workers…" : "Search"}
          </button>
        </div>
      </form>

      {initialQuery && !searched && !loading && (
        <p className="mt-3 text-sm text-slate-500" role="status">
          We couldn&apos;t match &ldquo;{initialQuery}&rdquo; to a service. Choose a category above and press Search.
        </p>
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      {loading && <p className="mt-8 text-sm text-slate-500">Searching workers…</p>}

      {!loading && searched && workers.length === 0 && !error && (
        <div className="mt-8 rounded-lg border border-slate-200 p-6 text-center">
          <p className="text-slate-600">No available workers found for this service/location.</p>
          <p className="mt-1 text-sm text-slate-400">
            Try increasing the search radius, choosing a different city, or another service.
          </p>
        </div>
      )}

      {!loading && workers.length > 0 && (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {workers.map((w) => (
              <WorkerCard
                key={w.id}
                worker={w}
                onViewProfile={(worker) => setProfileWorkerId(worker.id)}
                onBook={handleBook}
              />
            ))}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => runSearch(page - 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-slate-500">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => runSearch(page + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {profileWorkerId && (
        <WorkerProfilePanel
          workerId={profileWorkerId}
          onClose={() => setProfileWorkerId(null)}
          onBook={(worker) => {
            setProfileWorkerId(null);
            handleBook(worker);
          }}
        />
      )}
    </Container>
  );
}

export default WorkerSearch;
