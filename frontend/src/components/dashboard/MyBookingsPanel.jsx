import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as bookingService from "../../services/bookingService";
import * as reviewService from "../../services/reviewService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "./bookingStatus";
import PaymentSection from "./PaymentSection";
import ReviewForm from "../reviews/ReviewForm";

const CANCELLABLE_STATUSES = ["pending", "accepted"];

/**
 * The customer's own booking history — cancel eligible bookings and
 * review completed ones. Backend is the source of truth for what's
 * allowed (cancel only pending/accepted, review only completed +
 * not-already-reviewed); this UI just mirrors those rules so we don't
 * render buttons the API would reject.
 */
function MyBookingsPanel({ refreshKey }) {
  const { socket } = useSocket();
  const [onlineAvailable, setOnlineAvailable] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actioningId, setActioningId] = useState(null);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewedBookingIds, setReviewedBookingIds] = useState(new Set());

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [{ bookings: list, onlineAvailable: online }, { reviews }] = await Promise.all([
        bookingService.listMyBookings(),
        reviewService.listMyReviews(),
      ]);
      setBookings(list || []);
      setOnlineAvailable(online === true);
      setReviewedBookingIds(new Set((reviews || []).map((r) => String(r.booking?._id ?? r.booking))));
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load your bookings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  // Real-time: a worker accepting/starting/completing/rejecting one of
  // this customer's bookings should update the status badge immediately,
  // not just on next manual reload. Re-fetches rather than patching a
  // single row in place, since reviewedBookingIds/reviews may also be
  // affected (e.g. booking just became reviewable on completion).
  useEffect(() => {
    if (!socket) return undefined;

    const handleBookingUpdate = () => load();
    const events = [
      SOCKET_EVENTS.BOOKING_ACCEPTED,
      SOCKET_EVENTS.BOOKING_REJECTED,
      SOCKET_EVENTS.BOOKING_STARTED,
      SOCKET_EVENTS.BOOKING_COMPLETED,
      // Payment status can also change from outside this tab (e.g. the
      // Razorpay webhook confirming a payment right after checkout) —
      // reload so the payment badge stays accurate.
      SOCKET_EVENTS.PAYMENT_SUCCESS,
      SOCKET_EVENTS.PAYMENT_FAILED,
      SOCKET_EVENTS.PAYMENT_CASH_COLLECTED,
    ];
    events.forEach((event) => socket.on(event, handleBookingUpdate));

    return () => {
      events.forEach((event) => socket.off(event, handleBookingUpdate));
    };
  }, [socket]);

  const handleCancel = async (id) => {
    setActionError("");
    setActioningId(id);
    try {
      const { booking } = await bookingService.cancelBooking(id);
      setBookings((prev) => prev.map((b) => (b._id === id ? booking : b)));
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not cancel booking.");
    } finally {
      setActioningId(null);
    }
  };

  if (loading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (loadError) return <p className="text-sm text-red-600">{loadError}</p>;
  if (bookings.length === 0) {
    return <p className="text-sm text-slate-500">You haven't made any bookings yet.</p>;
  }

  return (
    <div>
      {actionError && <p className="mb-3 text-sm text-red-600">{actionError}</p>}
      <ul className="space-y-3">
        {bookings.map((b) => {
          const canCancel = CANCELLABLE_STATUSES.includes(b.status);
          const canReview = b.status === "completed" && !reviewedBookingIds.has(b._id);

          return (
            <li key={b._id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium capitalize text-slate-900">{b.category}</p>
                  <p className="text-sm text-slate-600">{b.description}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {b.address}, {b.city}
                  </p>
                  <p className="text-xs text-slate-400">{formatScheduledFor(b.scheduledFor)}</p>
                  {b.worker?.name && (
                    <p className="mt-1 text-xs text-slate-500">
                      Worker: {b.worker.name} {b.worker.phone ? `· ${b.worker.phone}` : ""}
                    </p>
                  )}
                  {b.price != null && <p className="text-xs text-slate-500">Price: ₹{b.price}</p>}
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[b.status] || ""}`}
                  >
                    {BOOKING_STATUS_LABEL[b.status] || b.status}
                  </span>

                  <Link to={`/bookings/${b._id}`} className="text-xs font-medium text-slate-600 underline">
                    View details
                  </Link>

                  {canCancel && (
                    <button
                      onClick={() => handleCancel(b._id)}
                      disabled={actioningId === b._id}
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                    >
                      {actioningId === b._id ? "…" : "Cancel"}
                    </button>
                  )}

                  {canReview && reviewingId !== b._id && (
                    <button
                      onClick={() => setReviewingId(b._id)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      Leave a review
                    </button>
                  )}
                  {b.status === "completed" && reviewedBookingIds.has(b._id) && (
                    <span className="text-xs text-slate-400">Reviewed ✓</span>
                  )}
                </div>
              </div>

              {reviewingId === b._id && (
                <ReviewForm
                  bookingId={b._id}
                  onSubmitted={() => {
                    setReviewedBookingIds((prev) => new Set(prev).add(b._id));
                    setReviewingId(null);
                  }}
                />
              )}

              <PaymentSection
                booking={b}
                onRefresh={load}
                onlineAvailable={onlineAvailable}
                onBookingUpdated={(updated) =>
                  setBookings((prev) => prev.map((row) => (row._id === updated._id ? updated : row)))
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default MyBookingsPanel;
