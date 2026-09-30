import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as bookingService from "../../services/bookingService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "./bookingStatus";

/**
 * PHASE 14E — Part 9. Surfaces the customer's most recent booking so
 * it doesn't get lost at the top of a long "Your bookings" list.
 * Reads from the same GET /bookings/mine endpoint as MyBookingsPanel
 * (no new API), just renders only the newest entry. Real-time updates
 * mirror MyBookingsPanel's event list so the status here never goes
 * stale relative to the full list below it.
 */
function RecentBookingCard() {
  const { socket } = useSocket();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const { bookings } = await bookingService.listMyBookings();
      const sorted = [...(bookings || [])].sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      );
      setBooking(sorted[0] || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load your recent booking.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleUpdate = () => load();
    const events = [
      SOCKET_EVENTS.BOOKING_ACCEPTED,
      SOCKET_EVENTS.BOOKING_REJECTED,
      SOCKET_EVENTS.BOOKING_STARTED,
      SOCKET_EVENTS.BOOKING_COMPLETED,
      SOCKET_EVENTS.PAYMENT_SUCCESS,
      SOCKET_EVENTS.PAYMENT_FAILED,
      SOCKET_EVENTS.PAYMENT_CASH_COLLECTED,
    ];
    events.forEach((event) => socket.on(event, handleUpdate));
    return () => events.forEach((event) => socket.off(event, handleUpdate));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);

  if (loading) {
    return (
      <div id="recent-booking" className="rounded-lg border border-slate-200 p-4">
        <p className="text-sm text-slate-500">Loading…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div id="recent-booking" className="rounded-lg border border-slate-200 p-4">
        <p className="text-sm text-red-600">{error}</p>
      </div>
    );
  }

  if (!booking) {
    return (
      <div id="recent-booking" className="rounded-lg border border-dashed border-slate-300 p-6 text-center">
        <p className="mb-3 text-sm text-slate-500">No bookings yet</p>
        <Link
          to="/workers/search"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Book a Service
        </Link>
      </div>
    );
  }

  return (
    <div id="recent-booking" className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium capitalize text-slate-900">{booking.category}</p>
          {booking.worker?.name && <p className="text-sm text-slate-600">Worker: {booking.worker.name}</p>}
          <p className="text-xs text-slate-400">{formatScheduledFor(booking.scheduledFor)}</p>
          {booking.price != null && <p className="mt-1 text-xs text-slate-500">Amount: ₹{booking.price}</p>}
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[booking.status] || ""}`}
        >
          {BOOKING_STATUS_LABEL[booking.status] || booking.status}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-4">
        <Link to={`/bookings/${booking._id}`} className="text-xs font-medium text-slate-900 underline">
          View details
        </Link>
        <a href="#bookings" className="text-xs font-medium text-slate-600 underline">
          All bookings ↓
        </a>
      </div>
    </div>
  );
}

export default RecentBookingCard;
