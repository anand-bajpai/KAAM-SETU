import { useAuth } from "../../context/AuthContext";
import { useEffect, useState } from "react";
import { bookingSession, loadBookingDraft, saveBookingDraft, clearBookingDraft } from "../../utils/bookingDraft";
import { useLocation } from "react-router-dom";
import { useBookableCategories } from "../../hooks/useBookableCategories";
import * as bookingService from "../../services/bookingService";


/**
 * Lets a customer create a booking. workerId is intentionally left out
 * of the default flow — the backend auto-matches the best eligible
 * worker (highest rating, then most completed jobs) for the chosen
 * category/city when no workerId is sent. "Find eligible workers"
 * lets the customer preview/choose one instead, matching the optional
 * "explicit worker" path the backend also supports.
 *
 * PHASE 8 — a worker can also arrive preselected via router state
 * (presetWorkerId/presetCategory/presetCity), set by WorkerSearch.jsx
 * when a customer picks "Book Worker" from search results. This is
 * just a starting selection — the customer can still change it,
 * and the backend re-validates the worker regardless.
 */
function BookingCreateForm({ onCreated }) {
  const { user } = useAuth();
  const owner = user?._id || user?.id;
  const routerLocation = useLocation();
  const preset = routerLocation.state || {};
  const BOOKABLE_CATEGORIES = useBookableCategories();

  // Restores the customer's draft (Phase 4) so a session that ends mid-form does not wipe it.
  // Route presets still win for category and city.
  const [form, setForm] = useState(() => {
    const draft = loadBookingDraft(bookingSession(), owner) || {};
    return {
      category: preset.presetCategory || draft.category || BOOKABLE_CATEGORIES[0]?.id || "",
      description: draft.description ?? "",
      address: draft.address ?? "",
      city: preset.presetCity || draft.city || "",
      scheduledDate: draft.scheduledDate ?? "",
      scheduledTime: draft.scheduledTime ?? "",
    };
  });

  // If the loaded category list doesn't contain the selected one (e.g.
  // the catalog differs from the static fallback), select the first.
  useEffect(() => {
    setForm((f) =>
      BOOKABLE_CATEGORIES.some((c) => c.id === f.category)
        ? f
        : { ...f, category: BOOKABLE_CATEGORIES[0]?.id || "" }
    );
  }, [BOOKABLE_CATEGORIES]);

  // Keep the draft in sessionStorage as the customer types (see utils/bookingDraft.js).
  useEffect(() => {
    saveBookingDraft(bookingSession(), form, owner);
  }, [form, owner]);
  const [selectedWorkerId, setSelectedWorkerId] = useState(preset.presetWorkerId || "");
  const [eligibleWorkers, setEligibleWorkers] = useState(null);
  const [loadingWorkers, setLoadingWorkers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    // Any change to category/city invalidates a previously loaded list.
    if (e.target.name === "category" || e.target.name === "city") {
      setEligibleWorkers(null);
      setSelectedWorkerId("");
    }
  };

  const findWorkers = async () => {
    if (!form.category || !form.city.trim()) {
      setMessage({ type: "error", text: "Pick a category and enter a city first." });
      return;
    }
    setMessage(null);
    setLoadingWorkers(true);
    try {
      const { workers } = await bookingService.listEligibleWorkers({
        category: form.category,
        city: form.city.trim(),
      });
      setEligibleWorkers(workers);
      setSelectedWorkerId("");
    } catch (err) {
      setMessage({ type: "error", text: err?.response?.data?.message || "Could not load workers." });
    } finally {
      setLoadingWorkers(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const payload = {
        category: form.category,
        description: form.description.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        scheduledDate: form.scheduledDate,
        scheduledTime: form.scheduledTime || undefined,
      };
      if (selectedWorkerId) payload.workerId = selectedWorkerId;

      const { booking } = await bookingService.createBooking(payload);

      setMessage({ type: "success", text: "Booking created! We'll notify you once a worker responds." });
      setForm({
        category: BOOKABLE_CATEGORIES[0]?.id || "",
        description: "",
        address: "",
        city: "",
        scheduledDate: "",
        scheduledTime: "",
      });
      clearBookingDraft(bookingSession(), owner);
      setEligibleWorkers(null);
      setSelectedWorkerId("");
      onCreated?.(booking);
    } catch (err) {
      setMessage({ type: "error", text: err?.response?.data?.message || "Could not create booking." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">Service category</label>
        <select
          name="category"
          value={form.category}
          onChange={handleChange}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
        >
          {BOOKABLE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">What needs doing?</label>
        <textarea
          name="description"
          required
          rows={3}
          value={form.description}
          onChange={handleChange}
          placeholder="e.g. Ceiling fan not working"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Address</label>
          <input
            name="address"
            required
            value={form.address}
            onChange={handleChange}
            placeholder="Sector 62, Noida"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
          <input
            name="city"
            required
            value={form.city}
            onChange={handleChange}
            placeholder="Noida"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Preferred date</label>
          <input
            type="date"
            name="scheduledDate"
            required
            min={new Date().toISOString().slice(0, 10)}
            value={form.scheduledDate}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Preferred time</label>
          <input
            type="time"
            name="scheduledTime"
            value={form.scheduledTime}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-700">Choose a worker (optional)</p>
            <p className="text-xs text-slate-500">
              Leave unset and we'll auto-match the best available worker for this category/city.
            </p>
          </div>
          <button
            type="button"
            onClick={findWorkers}
            disabled={loadingWorkers}
            className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            {loadingWorkers ? "Searching…" : "Find eligible workers"}
          </button>
        </div>

        {selectedWorkerId && eligibleWorkers === null && (
          <p className="mb-2 text-sm text-green-700">
            A worker you picked from search is preselected — you can still change it below.
          </p>
        )}

        {eligibleWorkers !== null && eligibleWorkers.length === 0 && (
          <p className="text-sm text-slate-500">
            No eligible workers right now — you can still submit and we'll auto-match once one is available,
            or try again shortly.
          </p>
        )}

        {eligibleWorkers && eligibleWorkers.length > 0 && (
          <ul className="space-y-2">
            {eligibleWorkers.map((w) => (
              <li key={w._id}>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm hover:border-slate-400">
                  <span>
                    <span className="font-medium text-slate-900">{w.name}</span>{" "}
                    <span className="text-slate-500">
                      · ⭐ {w.workerProfile?.rating ?? 0} · {w.workerProfile?.completedJobs ?? 0} jobs done
                    </span>
                  </span>
                  <input
                    type="radio"
                    name="selectedWorker"
                    checked={selectedWorkerId === w._id}
                    onChange={() => setSelectedWorkerId(w._id)}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {message && (
        <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-red-600"}`}>
          {message.text}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
      >
        {submitting ? "Booking…" : "Create booking"}
      </button>
    </form>
  );
}

export default BookingCreateForm;
