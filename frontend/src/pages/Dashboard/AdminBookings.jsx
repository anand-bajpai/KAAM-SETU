import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import * as adminBookingService from "../../services/adminBookingService";
import { BOOKING_STATUS_BADGE, BOOKING_STATUS_LABEL, formatScheduledFor } from "../../components/dashboard/bookingStatus";

/**
 * PHASE 9B — admin booking operations center. This is the deeper,
 * paginated/searchable counterpart to the quick overview already on
 * AdminDashboard/SuperAdminDashboard (components/dashboard/BookingManagementPanel.jsx,
 * left untouched) — that panel stays for an at-a-glance summary,
 * this page is where an admin actually finds a specific booking and
 * acts on it (assign/reassign a worker, cancel), via AdminBookingDetails.
 */

const STATUS_OPTIONS = ["", "pending", "accepted", "rejected", "in_progress", "completed", "cancelled"];
const PAYMENT_STATUS_OPTIONS = ["", "pending", "processing", "paid", "failed", "cancelled", "refunded"];
const PAGE_SIZE = 20;

function AdminBookings() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageBookings = isSuperAdmin || permissions.includes("manage_bookings");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [service, setService] = useState("");
  const [city, setCity] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const params = useMemo(() => {
    const p = { page, limit: PAGE_SIZE };
    if (search.trim()) p.search = search.trim();
    if (status) p.status = status;
    if (paymentStatus) p.paymentStatus = paymentStatus;
    if (service.trim()) p.service = service.trim();
    if (city.trim()) p.city = city.trim();
    if (dateFrom) p.dateFrom = dateFrom;
    if (dateTo) p.dateTo = dateTo;
    return p;
  }, [search, status, paymentStatus, service, city, dateFrom, dateTo, page]);

  useEffect(() => {
    if (!canManageBookings) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    adminBookingService
      .getAdminBookings(params)
      .then((data) => {
        if (cancelled) return;
        setBookings(data.bookings || []);
        setPagination(data.pagination || null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.message || "Could not load bookings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageBookings, params]);

  // Any filter change other than page itself should reset back to page 1.
  const updateFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  if (!canManageBookings) {
    return (
      <DashboardShell title="Booking operations">
        <p className="text-sm text-slate-500">
          You need the &quot;manage_bookings&quot; permission to view booking operations.
        </p>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell title="Booking operations">
      <p className="mb-6 text-sm text-slate-500">
        {isSuperAdmin
          ? "Platform-wide — every booking across every city."
          : "Restricted to bookings inside your managed cities."}
      </p>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          value={search}
          onChange={(e) => updateFilter(setSearch)(e.target.value)}
          placeholder="Search booking id, customer, worker, service…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500 lg:col-span-2"
        />
        <select
          value={status}
          onChange={(e) => updateFilter(setStatus)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s || "all"} value={s}>
              {s ? BOOKING_STATUS_LABEL[s] || s : "All statuses"}
            </option>
          ))}
        </select>
        <select
          value={paymentStatus}
          onChange={(e) => updateFilter(setPaymentStatus)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          {PAYMENT_STATUS_OPTIONS.map((s) => (
            <option key={s || "all"} value={s}>
              {s ? s : "All payment statuses"}
            </option>
          ))}
        </select>
        <input
          value={service}
          onChange={(e) => updateFilter(setService)(e.target.value)}
          placeholder="Service / category…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <input
          value={city}
          onChange={(e) => updateFilter(setCity)(e.target.value)}
          placeholder="City…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => updateFilter(setDateFrom)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => updateFilter(setDateTo)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
      </div>

      {loading && <p className="text-sm text-slate-500">Loading bookings…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && bookings.length === 0 && (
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
                <p className="mt-1 text-xs text-slate-500">
                  Customer: {b.user?.name || "—"} {b.user?.phone ? `· ${b.user.phone}` : ""}
                </p>
                <p className="text-xs text-slate-500">Worker: {b.worker?.name || "—"}</p>
                <p className="text-xs text-slate-400">{formatScheduledFor(b.scheduledFor)}</p>
              </div>

              <div className="flex flex-col items-end gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${BOOKING_STATUS_BADGE[b.status] || ""}`}>
                  {BOOKING_STATUS_LABEL[b.status] || b.status}
                </span>
                <span className="text-xs text-slate-500">Payment: {b.paymentStatus}</span>
                <Link
                  to={`/admin/bookings/${b._id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  View / manage
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </DashboardShell>
  );
}

export default AdminBookings;
