import { useCallback, useEffect, useState } from "react";
import * as earningsService from "../../services/earningsService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

const STATS = [
  { key: "totalEarnings", label: "Total earnings", tone: "text-green-700" },
  { key: "totalGross", label: "Gross revenue", tone: "text-slate-900" },
  { key: "totalCommission", label: "Platform commission", tone: "text-amber-700" },
  { key: "paidJobs", label: "Paid jobs", tone: "text-slate-900", isCount: true },
];

/**
 * Reads GET /earnings/me. Phase 5B-1's commission engine is the only
 * thing that ever writes commissionAmount/workerAmount on a Payment —
 * this just displays the totals, never recalculates anything client-side.
 */
function WorkerEarningsSummary() {
  const { socket } = useSocket();
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { earnings: data } = await earningsService.getMyEarnings();
      setEarnings(data);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load your earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Best-effort real-time refresh — a payment reaching "paid" (online
  // success or cash collection) should update these totals without a
  // manual page reload. Purely additive: no new socket architecture,
  // just listening to events Phase 5A/5B-1 already emit.
  useEffect(() => {
    if (!socket) return undefined;

    socket.on(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
    socket.on(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, load);

    return () => {
      socket.off(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
      socket.off(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, load);
    };
  }, [socket, load]);

  if (loading && !earnings) {
    return <p className="text-sm text-slate-500">Loading earnings…</p>;
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4">
        <p className="text-sm text-red-700">{error}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {STATS.map((stat) => (
        <div key={stat.key} className="rounded-lg border border-slate-200 p-4">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{stat.label}</h3>
          <p className={`text-2xl font-semibold ${stat.tone}`}>
            {stat.isCount ? (earnings?.[stat.key] ?? 0) : formatINR(earnings?.[stat.key])}
          </p>
        </div>
      ))}
    </div>
  );
}

export default WorkerEarningsSummary;
