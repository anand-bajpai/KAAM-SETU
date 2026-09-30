import { useCallback, useEffect, useState } from "react";
import * as earningsService from "../../services/earningsService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";

const formatINR = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;
const formatDate = (value) => (value ? new Date(value).toLocaleDateString("en-IN") : "—");

const STATS = [
  { key: "availableBalance", label: "Available balance", hint: "Ready to be paid out", tone: "text-green-700" },
  { key: "pendingBalance", label: "Pending balance", hint: "Awaiting job completion or transfer", tone: "text-amber-700" },
  { key: "settledAmount", label: "Settled amount", hint: "Paid out to you", tone: "text-slate-900" },
  { key: "commissionDeducted", label: "Commission deducted", hint: "Platform commission on paid jobs", tone: "text-slate-900" },
];

const STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-slate-200 text-slate-600",
};

/**
 * Worker payable balance + payout history. All figures come from
 * GET /earnings/balance and /earnings/payouts — nothing is computed here.
 */
function WorkerBalanceCard() {
  const { socket } = useSocket();
  const [balance, setBalance] = useState(null);
  const [payouts, setPayouts] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [b, p] = await Promise.all([
        earningsService.getMyBalance(),
        earningsService.getMyPayouts({ page, limit: 5 }),
      ]);
      setBalance(b.balance);
      setPayouts(p.payouts || []);
      setTotalPages(p.pagination?.totalPages || 0);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load your balance.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on(SOCKET_EVENTS.PAYOUT_COMPLETED, load);
    socket.on(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
    return () => {
      socket.off(SOCKET_EVENTS.PAYOUT_COMPLETED, load);
      socket.off(SOCKET_EVENTS.PAYMENT_SUCCESS, load);
    };
  }, [socket, load]);

  if (loading && !balance) return <p className="text-sm text-slate-500">Loading balance…</p>;

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4" role="alert">
        <p className="text-sm text-red-700">{error}</p>
        <button onClick={load} className="mt-2 text-sm font-medium text-red-700 underline">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s) => (
          <div key={s.key} className="rounded-lg border border-slate-200 p-4">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{s.label}</h3>
            <p className={`text-2xl font-semibold ${s.tone}`}>{formatINR(balance?.[s.key])}</p>
            <p className="mt-1 text-xs text-slate-400">{s.hint}</p>
          </div>
        ))}
      </div>

      {balance?.cashCommissionDue > 0 && (
        <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          You currently owe {formatINR(balance.cashCommissionDue)} platform commission from cash jobs.
        </p>
      )}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">Settlement history</h3>
      {payouts.length === 0 ? (
        <p className="text-sm text-slate-500">No payouts yet. Earnings from completed online jobs appear here once paid out.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                {["Date", "Jobs", "Earnings", "Adjustment", "Net paid", "Status", "Reference"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2 text-left font-medium text-slate-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payouts.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(p.completedAt || p.createdAt)}</td>
                  <td className="px-4 py-2">{p.paymentCount}</td>
                  <td className="px-4 py-2">{formatINR(p.workerAmount)}</td>
                  <td className="px-4 py-2">{p.adjustmentAmount ? `−${formatINR(p.adjustmentAmount)}` : "—"}</td>
                  <td className="px-4 py-2 font-medium">{formatINR(p.netAmount)}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_BADGE[p.status] || ""}`}>{p.status}</span>
                  </td>
                  <td className="px-4 py-2">{p.reference || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <button disabled={page <= 1} onClick={() => setPage((n) => n - 1)} className="rounded border px-3 py-1 disabled:opacity-40">Previous</button>
          <span className="text-slate-500">Page {page} of {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage((n) => n + 1)} className="rounded border px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}

export default WorkerBalanceCard;
