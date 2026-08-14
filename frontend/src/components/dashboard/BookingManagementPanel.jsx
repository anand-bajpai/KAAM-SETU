import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import * as bookingService from "../../services/bookingService";
import apiClient from "../../services/api";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "./bookingStatus";

const STATUS_TABS = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "accepted", label: "Accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "rejected", label: "Rejected" },
];

const STAT_CARDS = [
  { key: "total", label: "Total bookings" },
  { key: "pending", label: "Pending" },
  { key: "accepted", label: "Accepted" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

/**
 * Booking + worker oversight for admins (scoped to adminProfile.managedCities
 * on the backend) and super_admins (platform-wide). This component doesn't
 * re-implement scoping — it just renders whatever the backend returns,
 * since /bookings, /bookings/stats and /workers/stats already enforce it.
 */
function BookingManagementPanel() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageBookings = isSuperAdmin || permissions.includes("manage_bookings");

  const [statusTab, setStatusTab] = useState("");
  const [cityFilter, setCityFilter] = useState("");

  const [bookings, setBookings] = useState([]);
  const [bookingStats, setBookingStats] = useState(null);
  const [workerStats, setWorkerStats] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const params = useMemo(() => {
    const p = {};
    if (statusTab) p.status = statusTab;
    if (cityFilter.trim()) p.city = cityFilter.trim();
    return p;
  }, [statusTab, cityFilter]);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [bookingsRes, bookingStatsRes, workerStatsRes] = await Promise.all([
        bookingService.listAllBookings(params),
        bookingService.getBookingStats(),
        apiClient.get("/workers/stats"),
      ]);
      setBookings(bookingsRes.bookings || []);
      setBookingStats(bookingStatsRes.stats || null);
      setWorkerStats(workerStatsRes.data?.stats || null);
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load bookings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageBookings) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageBookings, params]);

  // Real-time: refresh the list/stats whenever a booking is created in
  // this admin's scope (backend already filters by managedCities — see
  // notifyAdminsForCity in backend/src/services/notification.service.js).
  useEffect(() => {
    if (!socket || !canManageBookings) return undefined;

    const handleNewBooking = () => load();
    socket.on(SOCKET_EVENTS.BOOKING_NEW, handleNewBooking);

    return () => {
      socket.off(SOCKET_EVENTS.BOOKING_NEW, handleNewBooking);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, canManageBookings, params]);

  if (!canManageBookings) {
    return (
      <p className="text-sm text-slate-500">
        You need the &quot;manage_bookings&quot; permission to view booking management.
      </p>
    );
  }

  return (
    <div>
      {bookingStats && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STAT_CARDS.map((card) => (
            <div key={card.key} className="rounded-lg border border-slate-200 p-3 text-center">
              <p className="text-2xl font-semibold text-slate-900">{bookingStats[card.key] ?? 0}</p>
              <p className="text-xs uppercase tracking-wide text-slate-500">{card.label}</p>
            </div>
          ))}
        </div>
      )}

      {workerStats && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-2xl font-semibold text-slate-900">{workerStats.total ?? 0}</p>
            <p className="text-xs uppercase tracking-wide text-slate-500">Workers</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-2xl font-semibold text-slate-900">{workerStats.pendingVerification ?? 0}</p>
            <p className="text-xs uppercase tracking-wide text-slate-500">Pending verification</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-2xl font-semibold text-slate-900">{workerStats.approved ?? 0}</p>
            <p className="text-xs uppercase tracking-wide text-slate-500">Approved workers</p>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key || "all"}
            onClick={() => setStatusTab(tab.key)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              statusTab === tab.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mb-4">
        <input
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          placeholder="Filter by city…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
      </div>

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}

      {!loading && !loadError && bookings.length === 0 && (
        <p className="text-sm text-slate-500">No bookings match these filters.</p>
      )}

      <ul className="space-y-3">
        {bookings.map((b) => (
          <li key={b._id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium capitalize text-slate-900">
                  {b.category} · {b.city}
                </p>
                <p className="text-sm text-slate-600">{b.description}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Customer: {b.user?.name || "—"} {b.user?.phone ? `· ${b.user.phone}` : ""}
                </p>
                <p className="text-xs text-slate-500">
                  Worker: {b.worker?.name || "—"} {b.worker?.phone ? `· ${b.worker.phone}` : ""}
                </p>
                <p className="text-xs text-slate-400">{formatScheduledFor(b.scheduledFor)}</p>
              </div>

              <span className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[b.status] || ""}`}>
                {BOOKING_STATUS_LABEL[b.status] || b.status}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default BookingManagementPanel;
