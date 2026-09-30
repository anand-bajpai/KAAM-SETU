/**
 * Zero-dependency horizontal bar list (no chart library in the project).
 * `formatValue` defaults to money so existing financial callers are
 * unchanged; count-based callers pass a plain-number formatter.
 * `barClassName` lets each chart pick its own colour.
 */
function formatMoney(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function FinancialBarList({
  rows,
  labelKey,
  valueKey,
  emptyLabel = "No data available.",
  formatValue = formatMoney,
  barClassName = "bg-navy-700",
}) {
  if (!rows || rows.length === 0) {
    return (
      <div className="flex min-h-[96px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center text-sm text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  const max = Math.max(...rows.map((r) => r[valueKey] || 0), 1);

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row[labelKey]}>
          <div className="mb-1 flex items-center justify-between gap-3 text-sm">
            <span className="truncate font-medium capitalize text-slate-700">{row[labelKey]}</span>
            <span className="shrink-0 tabular-nums text-slate-500">{formatValue(row[valueKey])}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barClassName}`}
              style={{ width: `${Math.max(4, ((row[valueKey] || 0) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default FinancialBarList;
