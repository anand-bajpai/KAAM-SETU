function formatMoney(amount) {
  if (amount === undefined || amount === null) return "—";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function formatNumber(value) {
  if (value === undefined || value === null) return "—";
  return Number(value).toLocaleString("en-IN");
}

function Card({ label, value, accent }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${accent || "text-slate-900"}`}>{value}</p>
    </div>
  );
}

/**
 * ============================================================
 * DASHBOARD KPI CARDS — PHASE 9D
 * ============================================================
 * Reads only from the `stats` object returned by GET /admin/dashboard
 * (backend/src/services/dashboard.service.js) — never recalculates,
 * sums, or derives a number client-side (spec section 26).
 *
 * `stats.scope` ("city" | "global") decides which extra cards render
 * (Total Admins / Total Services / Revenue only make sense for
 * super_admin's global view) — the same field the backend already
 * includes for exactly this purpose.
 * ============================================================
 */
function DashboardKpiCards({ stats }) {
  if (!stats) return null;

  const isGlobal = stats.scope === "global";
  const { users, workers, bookings, complaints, payments, commission } = stats;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card label="Total Users" value={formatNumber(users?.total)} />
      <Card label="Total Workers" value={formatNumber(workers?.total)} />
      <Card label="Active Workers" value={formatNumber(workers?.active)} accent="text-green-600" />
      <Card label="Pending Worker Verification" value={formatNumber(workers?.pending)} accent="text-amber-600" />

      {isGlobal && <Card label="Total Admins" value={formatNumber(stats.admins?.total)} />}
      {isGlobal && <Card label="Total Services" value={formatNumber(stats.services?.total)} />}
      {isGlobal && <Card label="Active Services" value={formatNumber(stats.services?.active)} accent="text-green-600" />}

      <Card label="Today's Bookings" value={formatNumber(bookings?.today)} />
      <Card label="Pending Bookings" value={formatNumber(bookings?.pending)} accent="text-amber-600" />
      <Card label="Accepted Bookings" value={formatNumber(bookings?.accepted)} />
      <Card label="In-Progress Bookings" value={formatNumber(bookings?.inProgress)} accent="text-purple-600" />
      <Card label="Completed Bookings" value={formatNumber(bookings?.completed)} accent="text-green-600" />
      <Card label="Cancelled Bookings" value={formatNumber(bookings?.cancelled)} accent="text-slate-500" />

      <Card label="Open Complaints" value={formatNumber(complaints?.open)} accent="text-red-600" />

      {isGlobal ? (
        <>
          <Card label="Total Revenue" value={formatMoney(stats.revenue?.total)} />
          <Card label="Worker Earnings" value={formatMoney(stats.revenue?.workerEarnings)} />
          <Card label="Platform Commission" value={formatMoney(stats.revenue?.platformCommission)} />
          <Card label="Pending Commission" value={formatMoney(commission?.pending)} accent="text-amber-600" />
          <Card label="Cash Settlement Pending" value={formatMoney(stats.cashSettlement?.pending)} accent="text-amber-600" />
        </>
      ) : (
        <>
          <Card label="Pending Payments" value={formatNumber(payments?.pending)} accent="text-amber-600" />
          <Card label="Cash Payments Pending" value={formatNumber(payments?.cashPending)} accent="text-amber-600" />
          <Card label="Commission Pending" value={formatMoney(commission?.pending)} accent="text-amber-600" />
        </>
      )}
    </div>
  );
}

export default DashboardKpiCards;
