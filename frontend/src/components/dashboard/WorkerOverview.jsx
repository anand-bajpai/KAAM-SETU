import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiDollarSign, FiCreditCard, FiCheckCircle, FiStar, FiBriefcase, FiMapPin } from "react-icons/fi";
import * as earningsService from "../../services/earningsService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import { AreaTrendChart, DonutChart } from "./charts";
import { GradientStat, Panel, Skeleton, formatMoney } from "./ui";
import { cn } from "../../utils/cn";

const STATUS_STYLE = {
  pending: "from-amber-500 to-orange-400",
  under_review: "from-blue-600 to-sky-400",
  approved: "from-emerald-600 to-teal-400",
  rejected: "from-rose-600 to-red-400",
  suspended: "from-rose-600 to-red-400",
};

const DAYS = 14;
const isoDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Last-14-days series of the worker's net earnings, built from real payment rows. */
function buildSeries(rows) {
  const today = new Date();
  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (DAYS - 1 - i));
    return { date: isoDay(d), amount: 0 };
  });
  const index = Object.fromEntries(days.map((d, i) => [d.date, i]));
  rows.forEach((r) => {
    if (!r.paidAt) return;
    const k = isoDay(new Date(r.paidAt));
    if (k in index) days[index[k]].amount += Number(r.workerAmount) || 0;
  });
  return days;
}

function WorkerOverview({ user, status, copy, isAvailable, updating, error, onToggle }) {
  const { socket } = useSocket();
  const [earnings, setEarnings] = useState(null);
  const [balance, setBalance] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const [e, b, h] = await Promise.all([
        earningsService.getMyEarnings(),
        earningsService.getMyBalance(),
        earningsService.getMyEarningsHistory({ page: 1, limit: 100 }),
      ]);
      setEarnings(e.earnings);
      setBalance(b.balance);
      setRows(h.earnings || []);
    } catch {
      /* stat cards fall back to zeros */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
    socket.on(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, load);
    return () => {
      socket.off(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
      socket.off(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);

  const series = useMemo(() => buildSeries(rows), [rows]);
  const weekTotal = series.slice(-7).reduce((s, d) => s + d.amount, 0);
  const split = useMemo(() => {
    const sum = (m) => rows.filter((r) => r.paymentMethod === m).reduce((s, r) => s + (Number(r.workerAmount) || 0), 0);
    return [
      { key: "cash", label: "Cash", value: sum("cash"), color: "#F59E0B" },
      { key: "online", label: "Online", value: sum("online"), color: "#3B82F6" },
    ];
  }, [rows]);

  const wp = user?.workerProfile || {};

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Status + availability */}
      <div className={cn("flex flex-col gap-4 rounded-2xl bg-gradient-to-r p-5 text-white shadow-card sm:flex-row sm:items-center sm:justify-between", STATUS_STYLE[status] || STATUS_STYLE.pending)}>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white/80">Namaste, {user?.name?.split(" ")[0] || "there"} 👋</p>
          <h2 className="mt-0.5 font-display text-xl font-bold !text-white">{copy.label}</h2>
          <p className="mt-1 max-w-xl text-sm text-white/90">{copy.message}</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-white/85">
            <FiMapPin aria-hidden="true" /> {wp.city || "City not set"}
            {wp.categories?.length ? ` · ${wp.categories.join(", ")}` : ""}
          </p>
        </div>

        {status === "approved" && (
          <div className="shrink-0 rounded-xl bg-white/15 p-3 backdrop-blur">
            <button
              type="button"
              role="switch"
              aria-checked={isAvailable}
              onClick={onToggle}
              disabled={updating}
              className="flex items-center gap-3 disabled:opacity-60"
            >
              <span className={cn("relative h-7 w-12 rounded-full transition", isAvailable ? "bg-white" : "bg-white/40")}>
                <span className={cn("absolute top-0.5 h-6 w-6 rounded-full transition-all", isAvailable ? "left-[22px] bg-emerald-500" : "left-0.5 bg-white")} />
              </span>
              <span className="text-left text-sm font-semibold">
                {updating ? "Updating…" : isAvailable ? "You're available" : "You're offline"}
                <span className="block text-xs font-normal text-white/80">Tap to switch</span>
              </span>
            </button>
            {error && <p className="mt-1 text-xs text-white">{error}</p>}
          </div>
        )}
      </div>

      {/* Colourful KPIs */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <GradientStat tone="green" icon={FiDollarSign} label="Total earnings" value={formatMoney(earnings?.totalEarnings || 0)} sub={`${formatMoney(weekTotal)} this week`} />
          <GradientStat tone="blue" icon={FiCreditCard} label="Available balance" value={formatMoney(balance?.availableBalance || 0)} sub={`${formatMoney(balance?.pendingBalance || 0)} pending`} />
          <GradientStat tone="orange" icon={FiCheckCircle} label="Completed jobs" value={wp.completedJobs ?? earnings?.paidJobs ?? 0} sub={`${earnings?.paidJobs ?? 0} paid`} />
          <GradientStat tone="purple" icon={FiStar} label="Rating" value={`${wp.rating ?? 0} / 5`} sub={`${wp.reviewCount ?? 0} reviews`} />
        </div>
      )}

      {/* Graphs */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Earnings — last 14 days" subtitle="Your net amount after commission">
          <AreaTrendChart data={series} valueKey="amount" color="#10B981" seriesLabel="Earnings" formatValue={(v) => formatMoney(v)} />
        </Panel>
        <Panel title="Cash vs online" subtitle="Where your money comes from">
          <DonutChart rows={split} centerLabel="Earned" emptyLabel="No paid jobs yet" />
        </Panel>
      </div>

      {status === "approved" && (
        <Link
          to="#jobs"
          className="flex items-center justify-between rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm font-semibold text-orange-700 transition hover:bg-orange-100"
        >
          <span className="flex items-center gap-2"><FiBriefcase aria-hidden="true" /> New requests are waiting in Jobs</span>
          <span>Open jobs →</span>
        </Link>
      )}
    </div>
  );
}

export default WorkerOverview;
