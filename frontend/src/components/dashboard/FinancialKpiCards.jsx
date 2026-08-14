function formatMoney(amount) {
  if (amount === undefined || amount === null) return "—";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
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
 * Spec section 3/19 KPI card set. Reads only from the `lifetime` +
 * `current` blocks of the overview response — never recalculates
 * anything client-side (spec section 29).
 */
function FinancialKpiCards({ overview }) {
  if (!overview) return null;
  const { lifetime, current } = overview;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card label="Total Revenue" value={formatMoney(lifetime.totalRevenue)} />
      <Card label="Platform Commission" value={formatMoney(lifetime.platformCommission)} />
      <Card label="Worker Earnings" value={formatMoney(lifetime.workerEarnings)} />
      <Card label="Paid Jobs" value={lifetime.paidJobs?.toLocaleString("en-IN") ?? "—"} />
      <Card label="Cash Revenue" value={formatMoney(lifetime.cashRevenue)} />
      <Card label="Online Revenue" value={formatMoney(lifetime.onlineRevenue)} />
      <Card label="Commission Due" value={formatMoney(current.commissionDue)} accent="text-amber-600" />
      <Card label="Commission Settled" value={formatMoney(current.commissionSettled)} accent="text-green-600" />
    </div>
  );
}

export default FinancialKpiCards;
