import { Link } from "react-router-dom";
import { FiArrowRight } from "react-icons/fi";
import { cn } from "../../utils/cn";

/* ---------- number formatting ---------- */
export function formatCount(value) {
  if (value === undefined || value === null) return "—";
  return Number(value).toLocaleString("en-IN");
}

export function formatMoney(amount) {
  if (amount === undefined || amount === null) return "—";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

/** ₹1.2L / ₹3.4Cr so big figures never overflow a card. */
export function formatMoneyCompact(amount) {
  if (amount === undefined || amount === null) return "—";
  const n = Number(amount);
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")}Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, "")}L`;
  return `₹${n.toLocaleString("en-IN")}`;
}

/* ---------- tones ---------- */
export const TONES = {
  navy: { tile: "bg-navy-50 text-navy-700", text: "text-navy-800" },
  orange: { tile: "bg-orange-50 text-orange-600", text: "text-orange-600" },
  green: { tile: "bg-emerald-50 text-emerald-600", text: "text-emerald-600" },
  amber: { tile: "bg-amber-50 text-amber-600", text: "text-amber-600" },
  red: { tile: "bg-red-50 text-red-600", text: "text-red-600" },
  purple: { tile: "bg-violet-50 text-violet-600", text: "text-violet-600" },
  blue: { tile: "bg-blue-50 text-blue-600", text: "text-blue-600" },
  slate: { tile: "bg-slate-100 text-slate-600", text: "text-slate-700" },
};

/* ---------- Panel: the one card style used everywhere ---------- */
export function Panel({ title, subtitle, action, children, className, bodyClassName }) {
  const hasHeader = title || action;
  return (
    <section className={cn("rounded-2xl border border-slate-200 bg-white shadow-sm", className)}>
      {hasHeader && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
          <div className="min-w-0">
            {title && <h3 className="font-display text-sm font-semibold text-navy-800">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn("px-4 pb-4 sm:px-5 sm:pb-5", hasHeader ? "pt-3" : "pt-4 sm:pt-5", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

/* ---------- StatCard: KPI with icon tile ---------- */
export function StatCard({ label, value, title, sub, icon: Icon, tone = "navy" }) {
  const t = TONES[tone] || TONES.navy;
  return (
    <div className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:shadow-card sm:p-4">
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <p
          title={title}
          className="mt-1 truncate font-display text-xl font-bold tabular-nums text-navy-800 sm:text-2xl"
        >
          {value}
        </p>
        {sub && <p className="mt-0.5 truncate text-xs text-slate-400">{sub}</p>}
      </div>
      {Icon && (
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg sm:h-10 sm:w-10", t.tile)}>
          <Icon />
        </span>
      )}
    </div>
  );
}

/* ---------- MiniStat: compact tile inside a Panel ---------- */
export function MiniStat({ label, value, tone = "navy" }) {
  const t = TONES[tone] || TONES.navy;
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="truncate text-xs text-slate-500">{label}</p>
      <p className={cn("mt-0.5 truncate font-display text-lg font-semibold tabular-nums", t.text)}>{value}</p>
    </div>
  );
}

/* ---------- CTA card linking to a deeper page ---------- */
export function CtaCard({ to, title, text, cta }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-r from-navy-800 to-navy-600 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h3 className="font-display text-base font-semibold text-white">{title}</h3>
        <p className="mt-1 text-sm text-navy-100">{text}</p>
      </div>
      <Link
        to={to}
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
      >
        {cta} <FiArrowRight />
      </Link>
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn("animate-pulse rounded-2xl bg-slate-100", className)} />;
}
