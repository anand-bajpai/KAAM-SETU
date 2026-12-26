import { useEffect, useMemo, useState } from "react";
import { FiRefreshCw, FiStar } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import * as dashboardService from "../../services/dashboardService";
import DashboardKpiCards from "./DashboardKpiCards";
import FinancialBarList from "./FinancialBarList";
import { AreaTrendChart, DonutChart, SegmentBar } from "./charts";
import { MiniStat, Panel, Skeleton } from "./ui";
import { formatCount, formatMoneyCompact } from "./format";
import { BOOKING_STATUS_COLOR, BOOKING_STATUS_LABEL } from "./bookingStatus";
import { COMPLAINT_STATUS_COLOR, COMPLAINT_STATUS_LABEL } from "./complaintStatus";

/**
 * ============================================================
 * OPERATIONAL DASHBOARD PANEL — PHASE 9D (redesigned layout)
 * ============================================================
 * Shared by AdminDashboard (city-scoped) and SuperAdminDashboard
 * (global). Calls the SAME two endpoints (GET /admin/dashboard,
 * GET /admin/analytics) regardless of role; the backend alone decides
 * city-scoped vs global data from req.user. Figures come straight from
 * the API — this component only lays them out as charts/cards.
 * ============================================================
 */
function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-[84px]" />
        ))}
      </div>
      <Skeleton className="h-28" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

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
    const byStatus = analytics?.bookings?.byStatus;
    if (!byStatus) return [];
    return Object.entries(byStatus).map(([key, value]) => ({
      key,
      label: BOOKING_STATUS_LABEL[key] || key,
      value,
      color: BOOKING_STATUS_COLOR[key] || "#94A3B8",
    }));
  }, [analytics]);

  const complaintStatusRows = useMemo(() => {
    const byStatus = analytics?.complaints?.byStatus;
    if (!byStatus) return [];
    return Object.entries(byStatus).map(([key, value]) => ({
      key,
      label: COMPLAINT_STATUS_LABEL[key] || key,
      value,
      color: COMPLAINT_STATUS_COLOR[key] || "#94A3B8",
    }));
  }, [analytics]);

  const pipelineSegments = useMemo(() => {
    const b = stats?.bookings || {};
    return [
      { label: "Pending", value: b.pending || 0, color: BOOKING_STATUS_COLOR.pending },
      { label: "Accepted", value: b.accepted || 0, color: BOOKING_STATUS_COLOR.accepted },
      { label: "In progress", value: b.inProgress || 0, color: BOOKING_STATUS_COLOR.in_progress },
      { label: "Completed", value: b.completed || 0, color: BOOKING_STATUS_COLOR.completed },
      { label: "Cancelled", value: b.cancelled || 0, color: BOOKING_STATUS_COLOR.cancelled },
    ];
  }, [stats]);

  const topServiceRows = analytics?.services?.top || [];
  const topWorkerRows = analytics?.workers?.topPerformers || [];
  const reviewDistributionRows = analytics?.reviews?.distribution
    ? [5, 4, 3, 2, 1].map((star) => ({ star: `${star} star`, count: analytics.reviews.distribution[star] || 0 }))
    : [];
  const cityBookingRows = analytics?.cityAnalytics?.bookingsByCity || [];
  const cityWorkerRows = analytics?.cityAnalytics?.workersByCity || [];
  const rangeLabel = range === "7d" ? "last 7 days" : "last 30 days";

  if (!canView) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        You need the &quot;view_dashboard&quot; permission to view operational analytics.
      </p>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ---- toolbar ---- */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">
          Analytics window · <span className="text-slate-700">{rangeLabel}</span>
        </p>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-0.5" role="group" aria-label="Analytics window">
            {["7d", "30d"].map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRange(option)}
                className={`rounded-[10px] px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  range === option ? "bg-white text-navy-800 shadow-sm" : "text-slate-500 hover:text-navy-800"
                }`}
              >
                {option === "7d" ? "7 days" : "30 days"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            aria-label="Refresh dashboard"
            title="Refresh"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <FiRefreshCw className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
      {loading && !stats && !error && <DashboardSkeleton />}

      {stats && !error && (
        <div className={`space-y-4 transition-opacity sm:space-y-5 ${loading ? "opacity-60" : ""}`}>
          <DashboardKpiCards stats={stats} />

          {/* ---- booking pipeline (current counts) ---- */}
          <Panel
            title="Booking pipeline"
            subtitle="Current bookings by stage"
            action={
              <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-600">
                Today: {formatCount(stats.bookings?.today)}
              </span>
            }
          >
            <SegmentBar segments={pipelineSegments} />
          </Panel>

          {/* ---- trend + status split ---- */}
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
            <Panel title="Booking trend" subtitle={`Bookings per day · ${rangeLabel}`} className="lg:col-span-2">
              <AreaTrendChart data={analytics?.bookings?.trend || []} valueKey="count" labelKey="date" />
            </Panel>
            <Panel title="Bookings by status" subtitle={`Created in the ${rangeLabel}`}>
              <DonutChart rows={bookingStatusRows} centerLabel="bookings" emptyLabel="no bookings" />
            </Panel>
          </div>

          {/* ---- services / complaints / rating ---- */}
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
            <Panel title="Top services" subtitle="By number of bookings">
              <FinancialBarList
                rows={topServiceRows}
                labelKey="service"
                valueKey="bookingCount"
                formatValue={formatCount}
                barClassName="bg-orange-500"
                emptyLabel="No bookings in this period."
              />
            </Panel>

            <Panel
              title="Complaints"
              subtitle="By status"
              action={
                <span className="text-xs text-slate-500">
                  High <b className="text-orange-600">{analytics?.complaints?.highPriority ?? 0}</b>
                  {" · "}Urgent <b className="text-red-600">{analytics?.complaints?.urgent ?? 0}</b>
                </span>
              }
            >
              <DonutChart rows={complaintStatusRows} centerLabel="complaints" emptyLabel="none yet" />
            </Panel>

            <Panel
              title="Platform rating"
              subtitle={`${analytics?.reviews?.reviewCount ?? 0} reviews`}
              action={
                <span className="flex items-center gap-1 font-display text-lg font-bold text-navy-800">
                  <FiStar className="fill-amber-400 text-amber-400" />
                  {analytics?.reviews?.averageRating ?? 0}
                  <span className="text-xs font-medium text-slate-400">/ 5</span>
                </span>
              }
            >
              <FinancialBarList
                rows={reviewDistributionRows}
                labelKey="star"
                valueKey="count"
                formatValue={formatCount}
                barClassName="bg-amber-400"
                emptyLabel="No reviews yet."
              />
            </Panel>
          </div>

          {/* ---- payments + workers ---- */}
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
            <Panel title="Payments & commission" className="lg:col-span-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MiniStat label="Total payments" value={formatMoneyCompact(analytics?.payments?.totalAmount)} />
                <MiniStat label="Successful" value={formatCount(analytics?.payments?.countByStatus?.paid ?? 0)} tone="green" />
                <MiniStat label="Failed" value={formatCount(analytics?.payments?.countByStatus?.failed ?? 0)} tone="red" />
                <MiniStat label="Commission outstanding" value={formatMoneyCompact(analytics?.commission?.outstanding)} tone="amber" />
                <MiniStat label="Cash commission pending" value={formatMoneyCompact(analytics?.cashSettlement?.commissionPending)} tone="amber" />
                <MiniStat label="Cash settled" value={formatMoneyCompact(analytics?.cashSettlement?.commissionSettled)} tone="green" />
              </div>
            </Panel>

            <Panel title="Worker overview" className="lg:col-span-2">
              <div className="grid grid-cols-2 gap-3">
                <MiniStat label="Verified" value={formatCount(analytics?.workers?.counts?.approved ?? 0)} />
                <MiniStat label="Pending" value={formatCount(analytics?.workers?.counts?.pending ?? 0)} tone="amber" />
                <MiniStat label="Suspended" value={formatCount(analytics?.workers?.counts?.suspended ?? 0)} tone="red" />
                <MiniStat label="Available" value={formatCount(analytics?.workers?.counts?.available ?? 0)} tone="green" />
              </div>
            </Panel>
          </div>

          {/* ---- city analytics (super_admin only) ---- */}
          {isSuperAdmin && analytics?.cityAnalytics && (
            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <Panel title="Bookings by city">
                <FinancialBarList
                  rows={cityBookingRows}
                  labelKey="city"
                  valueKey="bookingCount"
                  formatValue={formatCount}
                  barClassName="bg-navy-700"
                  emptyLabel="No data available for this period."
                />
              </Panel>
              <Panel title="Workers by city">
                <FinancialBarList
                  rows={cityWorkerRows}
                  labelKey="city"
                  valueKey="workerCount"
                  formatValue={formatCount}
                  barClassName="bg-emerald-500"
                  emptyLabel="No data available."
                />
              </Panel>
            </div>
          )}

          {/* ---- top workers ---- */}
          <Panel title="Top workers" subtitle={`Best performers · ${rangeLabel}`}>
            {topWorkerRows.length === 0 ? (
              <div className="flex min-h-[72px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-sm text-slate-400">
                No worker activity in this period.
              </div>
            ) : (
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                      <th className="w-10 py-2 pr-2">#</th>
                      <th className="py-2 pr-4">Worker</th>
                      <th className="py-2 pr-4">City</th>
                      <th className="py-2 pr-4">Rating</th>
                      <th className="py-2 pr-4 text-right">Jobs</th>
                      <th className="py-2 text-right">Reviews</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topWorkerRows.map((w, i) => (
                      <tr key={w.workerId} className="border-b border-slate-50 last:border-0">
                        <td className="py-2.5 pr-2 text-slate-400">{i + 1}</td>
                        <td className="py-2.5 pr-4">
                          <span className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-50 text-xs font-bold text-navy-700">
                              {(w.name || "?").trim()[0]?.toUpperCase()}
                            </span>
                            <span className="truncate font-medium text-navy-800">{w.name}</span>
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{w.city || "—"}</td>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <FiStar className="fill-amber-400 text-amber-400" />
                            {w.rating?.toFixed(1) ?? "0.0"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums text-slate-600">{w.completedJobs}</td>
                        <td className="py-2.5 text-right tabular-nums text-slate-600">{w.reviewCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

export default OperationalDashboardPanel;
