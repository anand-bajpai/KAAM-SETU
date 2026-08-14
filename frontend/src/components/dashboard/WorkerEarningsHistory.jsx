import { useCallback, useEffect, useState } from "react";
import * as earningsService from "../../services/earningsService";
import { useSocket } from "../../context/SocketContext";
import { SOCKET_EVENTS } from "../../constants/socketEvents";

const METHOD_TABS = [
  { key: "", label: "All" },
  { key: "cash", label: "Cash" },
  { key: "online", label: "Online" },
];

const COMMISSION_STATUS_LABEL = {
  not_applicable: "—",
  pending: "Pending",
  due: "Due",
  settled: "Settled",
};

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Reads GET /earnings/history — server-side paginated + filtered, so this
 * component never fetches "everything" and slices client-side.
 */
function WorkerEarningsHistory() {
  const { socket } = useSocket();

  const [paymentMethod, setPaymentMethod] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page };
      if (paymentMethod) params.paymentMethod = paymentMethod;
      if (from) params.from = from;
      if (to) params.to = to;

      const { earnings, pagination: pageInfo } = await earningsService.getMyEarningsHistory(params);
      setRows(earnings || []);
      setPagination(pageInfo);
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load your earnings history.");
    } finally {
      setLoading(false);
    }
  }, [page, paymentMethod, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  // Filter changes should always jump back to page 1 — otherwise a
  // worker could land on "page 3" of a filtered result set that only
  // has 1 page.
  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => load();
    socket.on(SOCKET_EVENTS.PAYMENT_SUCCESS, refresh);
    socket.on(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, refresh);
    return () => {
      socket.off(SOCKET_EVENTS.PAYMENT_SUCCESS, refresh);
      socket.off(SOCKET_EVENTS.PAYMENT_CASH_COLLECTED, refresh);
    };
  }, [socket, load]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="flex gap-2">
          {METHOD_TABS.map((tab) => (
            <button
              key={tab.key || "all"}
              onClick={() => changeFilter(setPaymentMethod)(tab.key)}
              className={`rounded-full border px-3 py-1 text-sm transition ${
                paymentMethod === tab.key
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 text-slate-600 hover:border-slate-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-sm text-slate-600">
          <label htmlFor="earnings-from">From</label>
          <input
            id="earnings-from"
            type="date"
            value={from}
            onChange={(e) => changeFilter(setFrom)(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
          />
          <label htmlFor="earnings-to">To</label>
          <input
            id="earnings-to"
            type="date"
            value={to}
            onChange={(e) => changeFilter(setTo)(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
          />
        </div>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading earnings history…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && !error && rows.length === 0 && (
        <p className="text-sm text-slate-500">No earnings yet.</p>
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-4">Booking</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Commission</th>
                  <th className="py-2 pr-4">Your earnings</th>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.paymentId} className="border-b border-slate-100">
                    <td className="py-2 pr-4 capitalize text-slate-900">{row.booking?.category || "—"}</td>
                    <td className="py-2 pr-4 text-slate-600">{formatDate(row.paidAt)}</td>
                    <td className="py-2 pr-4 text-slate-900">{formatINR(row.amount)}</td>
                    <td className="py-2 pr-4 text-amber-700">{formatINR(row.commissionAmount)}</td>
                    <td className="py-2 pr-4 font-medium text-green-700">{formatINR(row.workerAmount)}</td>
                    <td className="py-2 pr-4 capitalize text-slate-600">{row.paymentMethod}</td>
                    <td className="py-2 pr-4 text-slate-600">
                      {COMMISSION_STATUS_LABEL[row.commissionStatus] || row.commissionStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} total
            </span>
            <div className="flex gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default WorkerEarningsHistory;
