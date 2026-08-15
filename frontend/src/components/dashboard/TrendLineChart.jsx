/**
 * Zero-dependency SVG line/sparkline chart — the project has no chart
 * library installed (no recharts/chart.js/etc in package.json), same
 * reasoning as components/dashboard/FinancialBarList.jsx (spec section
 * 21: don't add a heavy dependency just for a couple of small charts).
 *
 * Renders a simple line + filled area for a `date`/`count` (or any
 * numeric `valueKey`) series. Pure presentation — every value comes
 * straight from the API response.
 */
function TrendLineChart({ data, valueKey = "count", labelKey = "date", height = 160, emptyLabel = "No data available for this period." }) {
  if (!data || data.length === 0) {
    return <p className="text-sm text-slate-500">{emptyLabel}</p>;
  }

  const width = 600;
  const padding = 24;
  const values = data.map((d) => Number(d[valueKey]) || 0);
  const max = Math.max(...values, 1);
  const min = 0;
  const stepX = data.length > 1 ? (width - padding * 2) / (data.length - 1) : 0;

  const points = values.map((v, i) => {
    const x = padding + i * stepX;
    const y = padding + (1 - (v - min) / (max - min || 1)) * (height - padding * 2);
    return [x, y];
  });

  const linePath = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join(" ");
  const areaPath =
    `M${points[0][0]},${height - padding} ` +
    points.map(([x, y]) => `L${x},${y}`).join(" ") +
    ` L${points[points.length - 1][0]},${height - padding} Z`;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="none" role="img" aria-label="Trend chart">
        <path d={areaPath} fill="rgb(15 23 42 / 0.06)" />
        <path d={linePath} fill="none" stroke="rgb(15 23 42)" strokeWidth="2" />
        {points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2.5" fill="rgb(15 23 42)" />
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-xs text-slate-500">
        <span>{data[0][labelKey]}</span>
        {data.length > 1 && <span>{data[data.length - 1][labelKey]}</span>}
      </div>
    </div>
  );
}

export default TrendLineChart;
