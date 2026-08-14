import { useEffect, useState } from "react";
import * as bookingService from "../../services/bookingService";
import * as complaintService from "../../services/complaintService";
import { COMPLAINT_CATEGORIES } from "./complaintStatus";

/**
 * PHASE 9C — "Raise a complaint" form, shared by the customer (
 * pages/Dashboard/MyComplaints.jsx) and worker dashboards. The
 * booking dropdown is populated from the SAME booking list endpoints
 * the rest of each dashboard already uses (bookingService.listMyBookings
 * / listAssignedBookings) — never a free-text booking id — so a user
 * can only ever pick a booking backend ownership checks will actually
 * accept (spec section 31: "Do not allow arbitrary booking IDs without
 * backend validation"). The backend re-verifies ownership itself
 * either way; this is purely a UX guardrail.
 */
function RaiseComplaintForm({ role, onCreated }) {
  const [bookings, setBookings] = useState([]);
  const [loadingBookings, setLoadingBookings] = useState(true);

  const [bookingId, setBookingId] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(COMPLAINT_CATEGORIES[0]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoadingBookings(true);
    const fetcher = role === "worker" ? bookingService.listAssignedBookings() : bookingService.listMyBookings();
    fetcher
      .then((data) => {
        if (cancelled) return;
        setBookings(data.bookings || []);
      })
      .catch(() => {
        if (!cancelled) setBookings([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingBookings(false);
      });
    return () => {
      cancelled = true;
    };
  }, [role]);

  const resetForm = () => {
    setBookingId("");
    setSubject("");
    setDescription("");
    setCategory(COMPLAINT_CATEGORIES[0]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!bookingId) {
      setError("Please select a booking.");
      return;
    }
    if (subject.trim().length < 3) {
      setError("Subject must be at least 3 characters.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Please describe the issue in at least 10 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await complaintService.createComplaint({
        bookingId,
        subject: subject.trim(),
        description: description.trim(),
        category,
      });
      setSuccess("Complaint submitted. An admin will review it shortly.");
      resetForm();
      if (typeof onCreated === "function") onCreated();
    } catch (err) {
      setError(err?.response?.data?.message || "Could not submit this complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-slate-200 p-4">
      <h3 className="font-semibold text-slate-900">Raise a complaint</h3>

      {loadingBookings ? (
        <p className="text-sm text-slate-500">Loading your bookings…</p>
      ) : bookings.length === 0 ? (
        <p className="text-sm text-slate-500">
          You don&apos;t have any bookings yet — a complaint must be tied to an existing booking.
        </p>
      ) : (
        <>
          <select
            value={bookingId}
            onChange={(e) => setBookingId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
          >
            <option value="">Select a booking…</option>
            {bookings.map((b) => (
              <option key={b._id} value={b._id}>
                {b.category} · {b.city} · {new Date(b.createdAt).toLocaleDateString()} ({b.status})
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
          >
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c} value={c} className="capitalize">
                {c}
              </option>
            ))}
          </select>

          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            maxLength={150}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
          />

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue…"
            maxLength={2000}
            rows={4}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
          />

          {error && <p className="text-sm text-red-600">{error}</p>}
          {success && <p className="text-sm text-green-600">{success}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? "Submitting…" : "Submit complaint"}
          </button>
        </>
      )}
    </form>
  );
}

export default RaiseComplaintForm;
