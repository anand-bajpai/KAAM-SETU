import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../../utils/cn";

/**
 * Zero-dependency SVG charts (the project deliberately has no chart
 * library). All charts are fully responsive (viewBox + w-full) and show
 * a clean empty state, so a brand-new platform with all-zero data
 * still looks intentional instead of broken.
 */

function parseLabel(label) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(label));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(label);
  if (Number.isNaN(d.getTime())) return String(label);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function smoothPath(points, yMin, yMax) {
  if (points.length < 3) return points.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const clamp = (v) => Math.min(Math.max(v, yMin), yMax);
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export function ChartEmpty({ children = "No data for this period." }) {
  return (
    <div className="flex min-h-[120px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center text-sm text-slate-400">
      {children}
    </div>
  );
}

/* ---------- Area / line trend with gridlines + hover tooltip ---------- */
export function AreaTrendChart({
  data,
  valueKey = "count",
  labelKey = "date",
  color = "#FF7A1A",
  formatValue = (v) => v,
  seriesLabel = "Bookings",
}) {
  const gradId = useId().replace(/:/g, "");
  const [hover, setHover] = useState(null);
  // Draw at the real pixel width so axis text stays readable on phones
  // (a fixed viewBox would shrink the labels along with the chart).
  const wrapRef = useRef(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => setW(Math.max(260, Math.round(el.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [data?.length]);

  if (!data || data.length === 0) return <ChartEmpty />;

  const H = W < 420 ? 200 : 240;
  const pl = 34;
  const pr = 12;
  const pt = 14;
  const pb = 28;
  const values = data.map((d) => Number(d[valueKey]) || 0);
  const rawMax = Math.max(...values, 0);
  const top = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4;
  const n = data.length;
  const stepX = n > 1 ? (W - pl - pr) / (n - 1) : 0;
  const xAt = (i) => (n > 1 ? pl + i * stepX : (W + pl - pr) / 2);
  const yAt = (v) => pt + (1 - v / top) * (H - pt - pb);
  const pts = values.map((v, i) => [xAt(i), yAt(v)]);
  const line = smoothPath(pts, pt, H - pb);
  const area = `${line} L${pts[n - 1][0]},${H - pb} L${pts[0][0]},${H - pb} Z`;
  const ticks = [0, 1, 2, 3, 4].map((k) => (top / 4) * k);
  const pick = (count) =>
    n <= count ? data.map((_, i) => i) : [...new Set(Array.from({ length: count }, (_, k) => Math.round((k * (n - 1)) / (count - 1))))];
  const labelIdx = pick(W < 420 ? 3 : W < 560 ? 4 : 5);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const i = n > 1 ? Math.round((x - pl) / stepX) : 0;
    setHover(Math.min(Math.max(i, 0), n - 1));
  };

  const hp = hover !== null ? pts[hover] : null;

  return (
    <div ref={wrapRef} className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block max-w-full touch-pan-y"
        role="img"
        aria-label={`${seriesLabel} trend`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={pl} x2={W - pr} y1={yAt(t)} y2={yAt(t)} stroke="#E2E8F0" strokeDasharray={t === 0 ? "0" : "3 4"} />
            <text x={pl - 8} y={yAt(t) + 3.5} textAnchor="end" fontSize="11" fill="#94A3B8">
              {formatValue(Math.round(t))}
            </text>
          </g>
        ))}

        <path d={area} fill={`url(#${gradId})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {labelIdx.map((i) => (
          <text key={i} x={xAt(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="11" fill="#94A3B8">
            {parseLabel(data[i][labelKey])}
          </text>
        ))}

        {hp && (
          <g>
            <line x1={hp[0]} x2={hp[0]} y1={pt} y2={H - pb} stroke={color} strokeOpacity="0.35" />
            <circle cx={hp[0]} cy={hp[1]} r="5" fill="#fff" stroke={color} strokeWidth="2.5" />
          </g>
        )}
        {!hp && n <= 12 && pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="#fff" stroke={color} strokeWidth="2" />)}
      </svg>

      {hp && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-navy-800 px-2.5 py-1.5 text-xs text-white shadow-card"
          style={{
            left: `${Math.min(Math.max((hp[0] / W) * 100, 10), 90)}%`,
            top: `${(hp[1] / H) * 100}%`,
            marginTop: "-10px",
          }}
        >
          <span className="text-navy-200">{parseLabel(data[hover][labelKey])}</span>
          <span className="ml-2 font-semibold">{formatValue(values[hover])}</span>
        </div>
      )}
    </div>
  );
}

/* ---------- Donut with centre total + legend ---------- */
export function DonutChart({ rows, centerLabel = "Total", emptyLabel = "No data yet" }) {
  const total = (rows || []).reduce((s, r) => s + (Number(r.value) || 0), 0);
  const R = 15.9155;
  let acc = 0;
  const segs =
    total > 0
      ? rows
          .filter((r) => r.value > 0)
          .map((r) => {
            const pct = (r.value / total) * 100;
            const seg = { ...r, pct, offset: acc };
            acc += pct;
            return seg;
          })
      : [];
  const gap = segs.length > 1 ? 1 : 0;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" role="img" aria-label="Distribution chart">
          <circle cx="21" cy="21" r={R} fill="none" stroke="#F1F5F9" strokeWidth="5" />
          {segs.map((s) => {
            const len = Math.max(s.pct - gap, 0.5);
            return (
              <circle
                key={s.key || s.label}
                cx="21"
                cy="21"
                r={R}
                fill="none"
                stroke={s.color}
                strokeWidth="5"
                strokeDasharray={`${len} ${100 - len}`}
                strokeDashoffset={-s.offset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold tabular-nums text-navy-800">{total.toLocaleString("en-IN")}</span>
          <span className="text-[11px] text-slate-400">{total > 0 ? centerLabel : emptyLabel}</span>
        </div>
      </div>

      <ul className="w-full space-y-1.5">
        {(rows || []).map((r) => (
          <li key={r.key || r.label} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
              <span className={cn("truncate", r.value > 0 ? "text-slate-700" : "text-slate-400")}>{r.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-slate-500">
              <span className={cn("font-semibold", r.value > 0 ? "text-navy-800" : "text-slate-400")}>
                {Number(r.value || 0).toLocaleString("en-IN")}
              </span>
              {total > 0 && <span className="ml-1.5 text-xs text-slate-400">{Math.round((r.value / total) * 100)}%</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Single stacked bar (pipeline) ---------- */
export function SegmentBar({ segments }) {
  const total = segments.reduce((s, x) => s + (Number(x.value) || 0), 0);
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Booking pipeline">
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <div
                key={s.label}
                title={`${s.label}: ${s.value}`}
                style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
                className="h-full min-w-[6px] first:rounded-l-full last:rounded-r-full"
              />
            ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="truncate text-slate-500">{s.label}</span>
            <span className="ml-auto font-semibold tabular-nums text-navy-800">{Number(s.value || 0).toLocaleString("en-IN")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
