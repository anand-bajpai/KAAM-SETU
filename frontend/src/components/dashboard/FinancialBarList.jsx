/**
 * Zero-dependency horizontal bar list — the project has no chart
 * library installed (no recharts/chart.js/etc in package.json), and
 * spec section 21 explicitly says not to add a heavy dependency just
 * for this. Plain Tailwind divs render perfectly readable bars for
 * "revenue by city/category" and "cash vs online" without one.
 *
 * PHASE 9D reuses this same component for COUNT-based rows (bookings
 * by status, complaints by status, top services/cities by booking
 * count, star-rating distribution) where formatting the value as money
 * would be wrong — `formatValue` defaults to the original money
 * formatter so every existing caller (FinancialDashboardPanel.jsx) is
 * unaffected, and count-based callers pass a plain-number formatter
 * instead.
 */
function formatMoney(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function FinancialBarList({ rows, labelKey, valueKey, emptyLabel = "No data available.", formatValue = formatMoney }) {
  if (!rows || rows.length === 0) {
    return <p className="text-sm text-slate-500">{emptyLabel}</p>;
  }

  const max = Math.max(...rows.map((r) => r[valueKey] || 0), 1);

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row[labelKey]}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="font-medium capitalize text-slate-700">{row[labelKey]}</span>
            <span className="text-slate-500">{formatValue(row[valueKey])}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-slate-900"
              style={{ width: `${Math.max(4, ((row[valueKey] || 0) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default FinancialBarList;
