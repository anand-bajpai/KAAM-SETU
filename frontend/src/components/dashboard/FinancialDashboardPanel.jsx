import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import * as financialReportService from "../../services/financialReportService";
import FinancialKpiCards from "./FinancialKpiCards";
import FinancialBarList from "./FinancialBarList";

function formatMoney(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

/**
 * ============================================================
 * FINANCIAL DASHBOARD PANEL — PHASE 5B-4
 * ============================================================
 *
 * Minimal financial overview + charts + worker table, shared by both
 * AdminDashboard.jsx (city-scoped) and SuperAdminDashboard.jsx
 * (global) — the backend alone decides scope based on req.user, this
 * component never filters by city itself except via the `city`
 * query param an admin can optionally narrow within their own
 * managedCities (spec section 22).
 *
 * Every figure shown comes straight from the API response — nothing
 * here computes a total, percentage, or aggregation client-side
 * (spec sections 6, 29).
 * ============================================================
 */
function FinancialDashboardPanel() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canView = isSuperAdmin || permissions.includes("view_financial_reports");
  const managedCities = user?.adminProfile?.managedCities || [];

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [groupBy, setGroupBy] = useState("daily");

  const [overview, setOverview] = useState(null);
  const [trend, setTrend] = useState([]);
  const [byCity, setByCity] = useState([]);
  const [byCategory, setByCategory] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState(null);

  const [workers, setWorkers] = useState([]);
  const [workerPagination, setWorkerPagination] = useState(null);
  const [workerPage, setWorkerPage] = useState(1);
  const [workerSearch, setWorkerSearch] = useState("");
  const [workerCity, setWorkerCity] = useState("");
  const [workerCategory, setWorkerCategory] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const dateParams = useMemo(() => {
    const p = {};
    if (appliedRange.from) p.from = appliedRange.from;
    if (appliedRange.to) p.to = appliedRange.to;
    return p;
  }, [appliedRange]);

  const loadCore = async () => {
    setLoading(true);
    setError("");
    try {
      const [overviewRes, trendRes, cityRes, categoryRes, methodsRes] = await Promise.all([
        financialReportService.getFinancialOverview(dateParams),
        financialReportService.getRevenueTrend({ ...dateParams, groupBy }),
        financialReportService.getRevenueByCity(dateParams),
        financialReportService.getRevenueByCategory(dateParams),
        financialReportService.getPaymentMethodSummary(dateParams),
      ]);
      setOverview(overviewRes.data);
      setTrend(trendRes.data?.trend || []);
      setByCity(cityRes.data || []);
      setByCategory(categoryRes.data || []);
      setPaymentMethods(methodsRes.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load financial data.");
    } finally {
      setLoading(false);
    }
  };

  const loadWorkers = async () => {
    try {
      const res = await financialReportService.getWorkerFinancialSummary({
        page: workerPage,
        limit: 10,
        search: workerSearch || undefined,
        city: workerCity || undefined,
        category: workerCategory || undefined,
      });
      setWorkers(res.data?.workers || []);
      setWorkerPagination(res.data?.pagination || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load worker financial summary.");
    }
  };

  useEffect(() => {
    if (canView) loadCore();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, dateParams, groupBy]);

  useEffect(() => {
    if (canView) loadWorkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, workerPage, workerSearch, workerCity, workerCategory]);

  const applyDateFilter = () => {
    setAppliedRange({ from, to });
  };

  const clearDateFilter = () => {
    setFrom("");
    setTo("");
    setAppliedRange({ from: "", to: "" });
  };

  if (!canView) {
    return (
      <p className="text-sm text-slate-500">
        You need the &quot;view_financial_reports&quot; permission to view financial reports.
      </p>
    );
  }

  const cityRows = byCity.map((r) => ({ city: r.city, revenue: r.revenue }));
  const categoryRows = byCategory.map((r) => ({ category: r.category, revenue: r.revenue }));
  const methodRows = paymentMethods
    ? [
        { method: "Cash", revenue: paymentMethods.cash.revenue },
        { method: "Online", revenue: paymentMethods.online.revenue },
      ]
    : [];

  return (
    <div>
      {/* ---- date filter ---- */}
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Trend</label>
          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>
        <button
          onClick={applyDateFilter}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Apply
        </button>
        {(appliedRange.from || appliedRange.to) && (
          <button onClick={clearDateFilter} className="text-sm text-slate-500 underline">
            Clear
          </button>
        )}
      </div>

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && overview && (
        <>
          <FinancialKpiCards overview={overview} />

          {overview.filtered && (
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Filtered ({appliedRange.from || "…"} → {appliedRange.to || "…"})
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <p className="text-sm text-slate-700">
                  Revenue: <span className="font-semibold">{formatMoney(overview.filtered.totalRevenue)}</span>
                </p>
                <p className="text-sm text-slate-700">
                  Commission:{" "}
                  <span className="font-semibold">{formatMoney(overview.filtered.platformCommission)}</span>
                </p>
                <p className="text-sm text-slate-700">
                  Worker Earnings:{" "}
                  <span className="font-semibold">{formatMoney(overview.filtered.workerEarnings)}</span>
                </p>
              </div>
            </div>
          )}

          {isSuperAdmin && overview.platform && (
            <div className="mt-8">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Platform</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Users</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.platform.totalUsers}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Workers</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.platform.totalWorkers}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Workers</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.platform.activeWorkers}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Admins</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.platform.totalAdmins}</p>
                </div>
              </div>
            </div>
          )}

          {/* ---- charts ---- */}
          <div className="mt-10 grid gap-8 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Revenue trend ({groupBy})
              </h3>
              {trend.length === 0 ? (
                <p className="text-sm text-slate-500">No revenue in this period.</p>
              ) : (
                <FinancialBarList rows={trend} labelKey="date" valueKey="revenue" />
              )}
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Cash vs online
              </h3>
              <FinancialBarList rows={methodRows} labelKey="method" valueKey="revenue" />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Revenue by city
              </h3>
              <FinancialBarList rows={cityRows} labelKey="city" valueKey="revenue" />
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Revenue by category
              </h3>
              <FinancialBarList rows={categoryRows} labelKey="category" valueKey="revenue" />
            </div>
          </div>

          {/* ---- worker financial summary ---- */}
          <div className="mt-10">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Worker financial summary
            </h3>

            <div className="mb-4 flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Search worker name…"
                value={workerSearch}
                onChange={(e) => {
                  setWorkerPage(1);
                  setWorkerSearch(e.target.value);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              {!isSuperAdmin && managedCities.length > 0 && (
                <select
                  value={workerCity}
                  onChange={(e) => {
                    setWorkerPage(1);
                    setWorkerCity(e.target.value);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="">All managed cities</option>
                  {managedCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                placeholder="Category…"
                value={workerCategory}
                onChange={(e) => {
                  setWorkerPage(1);
                  setWorkerCategory(e.target.value);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            {workers.length === 0 ? (
              <p className="text-sm text-slate-500">No financial data available.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Worker</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Jobs</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Revenue</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Commission</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Earnings</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Due</th>
                      <th className="px-4 py-2 text-left font-medium text-slate-500">Settled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workers.map((w) => (
                      <tr key={w.workerId}>
                        <td className="px-4 py-2 text-slate-700">{w.workerName || "—"}</td>
                        <td className="px-4 py-2 text-slate-700">{w.totalJobs}</td>
                        <td className="px-4 py-2 text-slate-700">{formatMoney(w.totalRevenue)}</td>
                        <td className="px-4 py-2 text-slate-700">{formatMoney(w.totalCommission)}</td>
                        <td className="px-4 py-2 text-slate-700">{formatMoney(w.workerEarnings)}</td>
                        <td className="px-4 py-2 text-amber-700">{formatMoney(w.commissionDue)}</td>
                        <td className="px-4 py-2 text-green-700">{formatMoney(w.commissionSettled)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {workerPagination && workerPagination.total > 0 && (
              <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
                <span>
                  Page {workerPagination.page} of {workerPagination.totalPages || 1} · {workerPagination.total}{" "}
                  worker(s)
                </span>
                <button
                  disabled={workerPage <= 1}
                  onClick={() => setWorkerPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  disabled={workerPage >= (workerPagination.totalPages || 1)}
                  onClick={() => setWorkerPage((p) => p + 1)}
                  className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default FinancialDashboardPanel;
