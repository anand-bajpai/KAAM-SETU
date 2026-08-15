import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import * as dashboardService from "../../services/dashboardService";
import DashboardKpiCards from "./DashboardKpiCards";
import TrendLineChart from "./TrendLineChart";
import FinancialBarList from "./FinancialBarList";
import { BOOKING_STATUS_LABEL } from "./bookingStatus";
import { COMPLAINT_STATUS_LABEL } from "./complaintStatus";

function formatMoney(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function formatCount(value) {
  return Number(value || 0).toLocaleString("en-IN");
}

/**
 * ============================================================
 * OPERATIONAL DASHBOARD PANEL — PHASE 9D
 * ============================================================
 *
 * Shared by both AdminDashboard.jsx (city-scoped) and
 * SuperAdminDashboard.jsx (global) — same reuse pattern as
 * FinancialDashboardPanel.jsx. Calls the SAME two endpoints
 * (GET /admin/dashboard, GET /admin/analytics) regardless of role;
 * the backend alone decides city-scoped vs global data from req.user
 * (spec sections 5, 8, 36) — this component never filters by city
 * itself.
 *
 * Every figure shown comes straight from the API response — nothing
 * here computes a total, percentage, or aggregation client-side (spec
 * sections 26, 29).
 * ============================================================
 */
function OperationalDashboardPanel() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canView = isSuperAdmin || permissions.includes("view_dashboard");

  const [range, setRange] = useState("7d");
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, analyticsRes] = await Promise.all([
        dashboardService.getDashboardStats(),
        dashboardService.getDashboardAnalytics({ range }),
      ]);
      setStats(statsRes.stats);
      setAnalytics(analyticsRes.analytics);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        setError(err?.response?.data?.message || "You don't have permission to view this dashboard.");
      } else {
        setError("Unable to load dashboard data.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canView) loadDashboard();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, range]);

  const bookingStatusRows = useMemo(() => {
    if (!analytics?.bookings?.byStatus) return [];
    return Object.entries(analytics.bookings.byStatus).map(([status, count]) => ({
      status: BOOKING_STATUS_LABEL[status] || status,
      count,
    }));
  }, [analytics]);

  const complaintStatusRows = useMemo(() => {
    if (!analytics?.complaints?.byStatus) return [];
    return Object.entries(analytics.complaints.byStatus).map(([status, count]) => ({
      status: COMPLAINT_STATUS_LABEL[status] || status,
      count,
    }));
  }, [analytics]);

  const topServiceRows = analytics?.services?.top || [];
  const topWorkerRows = analytics?.workers?.topPerformers || [];
  const reviewDistributionRows = analytics?.reviews?.distribution
    ? [5, 4, 3, 2, 1].map((star) => ({ star: `${star} star`, count: analytics.reviews.distribution[star] || 0 }))
    : [];
  const cityBookingRows = analytics?.cityAnalytics?.bookingsByCity || [];
  const cityWorkerRows = analytics?.cityAnalytics?.workersByCity || [];

  if (!canView) {
    return (
      <p className="text-sm text-slate-500">
        You need the &quot;view_dashboard&quot; permission to view operational analytics.
      </p>
    );
  }

  return (
    <div>
      {/* ---- range filter ---- */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label className="text-xs font-medium text-slate-500">Analytics window</label>
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          {["7d", "30d"].map((option) => (
            <button
              key={option}
              onClick={() => setRange(option)}
              className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                range === option ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {option === "7d" ? "Last 7 days" : "Last 30 days"}
            </button>
          ))}
        </div>
        <button
          onClick={loadDashboard}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Refresh
        </button>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading dashboard…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && stats && (
        <>
          <DashboardKpiCards stats={stats} />

          <div className="mt-10 grid gap-8 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Booking trend ({range === "7d" ? "last 7 days" : "last 30 days"})
              </h3>
              <TrendLineChart data={analytics?.bookings?.trend || []} valueKey="count" labelKey="date" />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Bookings by status
              </h3>
              <FinancialBarList
                rows={bookingStatusRows}
                labelKey="status"
                valueKey="count"
                formatValue={formatCount}
                emptyLabel="No bookings in this period."
              />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Top services by bookings
              </h3>
              <FinancialBarList
                rows={topServiceRows}
                labelKey="service"
                valueKey="bookingCount"
                formatValue={formatCount}
                emptyLabel="No bookings in this period."
              />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Complaints by status
              </h3>
              <FinancialBarList
                rows={complaintStatusRows}
                labelKey="status"
                valueKey="count"
                formatValue={formatCount}
                emptyLabel="No complaints found."
              />
              <p className="mt-3 text-xs text-slate-500">
                High priority:{" "}
                <span className="font-semibold text-orange-700">{analytics?.complaints?.highPriority ?? 0}</span>
                {"  ·  "}
                Urgent: <span className="font-semibold text-red-700">{analytics?.complaints?.urgent ?? 0}</span>
              </p>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Worker overview</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <p className="text-slate-600">
                  Verified: <span className="font-semibold text-slate-900">{analytics?.workers?.counts?.approved ?? 0}</span>
                </p>
                <p className="text-slate-600">
                  Pending: <span className="font-semibold text-amber-600">{analytics?.workers?.counts?.pending ?? 0}</span>
                </p>
                <p className="text-slate-600">
                  Suspended: <span className="font-semibold text-red-600">{analytics?.workers?.counts?.suspended ?? 0}</span>
                </p>
                <p className="text-slate-600">
                  Available: <span className="font-semibold text-green-600">{analytics?.workers?.counts?.available ?? 0}</span>
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Platform rating</h3>
              <p className="mb-3 text-sm text-slate-600">
                Average:{" "}
                <span className="font-semibold text-slate-900">{analytics?.reviews?.averageRating ?? 0} / 5</span> (
                {analytics?.reviews?.reviewCount ?? 0} reviews)
              </p>
              <FinancialBarList
                rows={reviewDistributionRows}
                labelKey="star"
                valueKey="count"
                formatValue={formatCount}
                emptyLabel="No reviews yet."
              />
            </div>
          </div>

          {/* ---- top workers table ---- */}
          <div className="mt-10">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Top workers</h3>
            {topWorkerRows.length === 0 ? (
              <p className="text-sm text-slate-500">No worker activity in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-4">Worker</th>
                      <th className="py-2 pr-4">City</th>
                      <th className="py-2 pr-4">Rating</th>
                      <th className="py-2 pr-4">Completed jobs</th>
                      <th className="py-2 pr-4">Reviews</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topWorkerRows.map((w) => (
                      <tr key={w.workerId} className="border-b border-slate-100">
                        <td className="py-2 pr-4 font-medium text-slate-900">{w.name}</td>
                        <td className="py-2 pr-4 text-slate-600">{w.city || "—"}</td>
                        <td className="py-2 pr-4 text-slate-600">{w.rating?.toFixed(1) ?? "0.0"}</td>
                        <td className="py-2 pr-4 text-slate-600">{w.completedJobs}</td>
                        <td className="py-2 pr-4 text-slate-600">{w.reviewCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ---- payment / commission / cash settlement overview ---- */}
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Payments</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{formatMoney(analytics?.payments?.totalAmount)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Successful Payments</p>
              <p className="mt-1 text-2xl font-semibold text-green-600">{analytics?.payments?.countByStatus?.paid ?? 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Failed Payments</p>
              <p className="mt-1 text-2xl font-semibold text-red-600">{analytics?.payments?.countByStatus?.failed ?? 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Commission Outstanding</p>
              <p className="mt-1 text-2xl font-semibold text-amber-600">{formatMoney(analytics?.commission?.outstanding)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cash Commission Pending</p>
              <p className="mt-1 text-2xl font-semibold text-amber-600">
                {formatMoney(analytics?.cashSettlement?.commissionPending)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cash Settled</p>
              <p className="mt-1 text-2xl font-semibold text-green-600">
                {formatMoney(analytics?.cashSettlement?.commissionSettled)}
              </p>
            </div>
          </div>

          {/* ---- city analytics (super_admin only) ---- */}
          {isSuperAdmin && analytics?.cityAnalytics && (
            <div className="mt-10 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Bookings by city</h3>
                <FinancialBarList
                  rows={cityBookingRows}
                  labelKey="city"
                  valueKey="bookingCount"
                  formatValue={formatCount}
                  emptyLabel="No data available for this period."
                />
              </div>
              <div>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Workers by city</h3>
                <FinancialBarList
                  rows={cityWorkerRows}
                  labelKey="city"
                  valueKey="workerCount"
                  formatValue={formatCount}
                  emptyLabel="No data available."
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default OperationalDashboardPanel;
