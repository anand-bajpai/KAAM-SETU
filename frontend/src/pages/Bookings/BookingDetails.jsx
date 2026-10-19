import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import * as bookingService from "../../services/bookingService";
import * as paymentService from "../../services/paymentService";
import * as reviewService from "../../services/reviewService";
import ReviewForm from "../../components/reviews/ReviewForm";
import {
  BOOKING_STATUS_BADGE,
  BOOKING_STATUS_LABEL,
  formatScheduledFor,
} from "../../components/dashboard/bookingStatus";

// Happy-path order of the booking state machine (see models/Booking.js).
const PROGRESS = ["pending", "accepted", "in_progress", "completed"];
const PROGRESS_LABEL = {
  pending: "Requested",
  accepted: "Accepted",
  in_progress: "Work started",
  completed: "Completed",
};

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Row({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
      <dt className="w-40 flex-shrink-0 text-sm text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-900">{children}</dd>
    </div>
  );
}

function ProgressBar({ status }) {
  if (status === "rejected" || status === "cancelled") {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
        This booking was {status === "rejected" ? "rejected by the worker" : "cancelled"}.
      </p>
    );
  }
  const current = PROGRESS.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
      {PROGRESS.map((step, i) => (
        <li
          key={step}
          className={`rounded-full px-3 py-1 font-medium ${
            i <= current ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-400"
          }`}
        >
          {PROGRESS_LABEL[step]}
        </li>
      ))}
    </ol>
  );
}

/**
 * Read-only booking detail for the customer or worker that owns the
 * booking. GET /bookings/:id is ownership-checked server-side (others get
 * 404). Actions that already exist elsewhere (cancel, pay, review,
 * complaint) stay in the dashboard — this page links there instead of
 * duplicating them.
 */
// Mirrors the backend rule (booking.controller.js cancelBooking). The server enforces it on every request.
const CANCELLABLE_STATUSES = ["pending", "accepted"];

function BookingDetails() {
  const { bookingId } = useParams();
  const { user } = useAuth();
  const [booking, setBooking] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState("");
  // null = not checked yet, true/false = whether this customer already reviewed this booking (Phase 4).
  const [reviewed, setReviewed] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    bookingService
      .getBookingById(bookingId)
      .then(async ({ booking: b }) => {
        if (cancelled) return;
        setBooking(b);
        try {
          const res = await paymentService.getPaymentsForBooking(bookingId);
          if (!cancelled) setPayments(res.payments || []);
        } catch {
          // Payment info is supplementary; the booking itself still renders.
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message || "Could not load this booking.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  const dashboardPath = ROLE_DASHBOARD_PATH?.[user?.role] || "/";
  const isCustomer = user?.role === "user";
  const canCancel = isCustomer && CANCELLABLE_STATUSES.includes(booking?.status);

  useEffect(() => {
    if (!booking || booking.status !== "completed" || user?.role !== "user") return undefined;
    let cancelled = false;
    reviewService
      .getMyReviews({ limit: 100 })
      .then((res) => {
        if (cancelled) return;
        const ids = (res?.reviews || []).map((r) => String(r.booking?._id ?? r.booking));
        setReviewed(ids.includes(String(booking._id)));
      })
      .catch(() => {
        // If the check fails, show the form anyway: the server rejects a duplicate review.
        if (!cancelled) setReviewed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booking, user]);

  const handleCancel = async () => {
    if (!booking || !window.confirm("Cancel this booking? This cannot be undone.")) return;
    setActionError("");
    setCancelling(true);
    try {
      const res = await bookingService.cancelBooking(booking._id);
      setBooking(res.booking);
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not cancel this booking.");
    } finally {
      setCancelling(false);
    }
  };
  const counterpart = isCustomer ? booking?.worker : booking?.user;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <Helmet>
        <title>Booking details | KaamSetu</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <Link to={dashboardPath} className="text-sm text-slate-600 underline">
        ← Back to dashboard
      </Link>

      {loading && <p className="mt-6 text-sm text-slate-500">Loading…</p>}
      {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

      {booking && (
        <div className="mt-4 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold capitalize text-slate-900 sm:text-2xl">
                {booking.category}
              </h1>
              <p className="text-xs text-slate-400">Booking #{String(booking._id).slice(-8)}</p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[booking.status] || ""}`}
            >
              {BOOKING_STATUS_LABEL[booking.status] || booking.status}
            </span>
          </div>

          <ProgressBar status={booking.status} />

          <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-4">
            <Row label="Description">{booking.description || "—"}</Row>
            <Row label="Address">
              {booking.address}, {booking.city}
            </Row>
            <Row label="Preferred time">{formatScheduledFor(booking.scheduledFor)}</Row>
            <Row label={isCustomer ? "Worker" : "Customer"}>
              {counterpart?.name || "—"}
              {counterpart?.phone ? ` · ${counterpart.phone}` : ""}
            </Row>
            {booking.price != null && <Row label="Price">₹{booking.price}</Row>}
            {booking.statusReason && <Row label="Reason">{booking.statusReason}</Row>}
            <Row label="Requested on">{formatDateTime(booking.createdAt)}</Row>
            {booking.completedAt && <Row label="Completed on">{formatDateTime(booking.completedAt)}</Row>}
          </dl>

          <section>
            <h2 className="mb-2 text-sm font-semibold text-slate-900">Payment</h2>
            {payments.length === 0 ? (
              <p className="text-sm text-slate-500">
                {booking.status === "completed"
                  ? "No payment recorded yet. You can pay from your dashboard."
                  : "Payment opens once the job is completed."}
              </p>
            ) : (
              <ul className="space-y-2">
                {payments.map((p) => (
                  <li
                    key={p._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-4 py-3 text-sm"
                  >
                    <span className="text-slate-700">
                      ₹{p.amount} · <span className="capitalize">{p.paymentMethod}</span>
                    </span>
                    <span className="text-xs font-medium capitalize text-slate-600">
                      {p.paymentStatus}
                      {p.paidAt ? ` · ${formatDateTime(p.paidAt)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {isCustomer && booking.status === "completed" && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">Your review</h2>
              {reviewed === null && <p className="text-sm text-slate-500">Checking review status…</p>}
              {reviewed === true && <p className="text-sm text-slate-700">Thanks. Your review for this job is recorded.</p>}
              {reviewed === false && (
                <ReviewForm bookingId={booking._id} onSubmitted={() => setReviewed(true)} />
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 pt-4 text-sm">
            {canCancel && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="rounded-lg border border-red-300 px-4 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {cancelling ? "Cancelling…" : "Cancel booking"}
              </button>
            )}
            {actionError && (
              <p role="alert" className="w-full text-sm text-red-600">
                {actionError}
              </p>
            )}
            <Link to={`${dashboardPath}#${isCustomer ? "bookings" : "jobs"}`} className="font-medium text-slate-900 underline">
              Manage in dashboard
            </Link>
            <Link to="/complaints" className="font-medium text-slate-900 underline">
              Raise or view complaints
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookingDetails;
