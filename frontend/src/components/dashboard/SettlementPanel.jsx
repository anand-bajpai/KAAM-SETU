import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import * as settlementService from "../../services/settlementService";
import { SOCKET_EVENTS } from "../../constants/socketEvents";

const STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-slate-200 text-slate-600",
};

function formatMoney(amount) {
  if (amount === undefined || amount === null) return "—";
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN");
}

/**
 * ============================================================
 * SETTLEMENT PANEL — PHASE 5B-3
 * ============================================================
 *
 * Minimal admin/super_admin view for cash commission settlement
 * (spec sections 23-25): commission due, commission settled, and
 * settlement history, plus the "Settle Commission" action. This is
 * intentionally NOT the full financial reporting dashboard (revenue
 * analytics, charts, monthly reports) — that's Phase 5B-4.
 *
 * The backend is always the source of truth for the settlement
 * amount — this panel never lets the admin type/edit an amount, it
 * only ever confirms/displays payment.commissionAmount as returned
 * by the API (spec section 25).
 * ============================================================
 */
function SettlementPanel() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageSettlements = isSuperAdmin || permissions.includes("manage_settlements");

  const [tab, setTab] = useState("due"); // "due" | "history"
  const [statusFilter, setStatusFilter] = useState("");

  const [duePayments, setDuePayments] = useState([]);
  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [settlingId, setSettlingId] = useState(null);
  const [actionError, setActionError] = useState("");

  const historyParams = useMemo(() => {
    const p = { page: 1, limit: 20 };
    if (statusFilter) p.status = statusFilter;
    return p;
  }, [statusFilter]);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      if (tab === "due") {
        const res = await settlementService.getDueCommissions({ page: 1, limit: 20 });
        setDuePayments(res.payments || []);
        setPagination(res.pagination || null);
      } else {
        const res = await settlementService.getSettlementHistory(historyParams);
        setHistory(res.settlements || []);
        setPagination(res.pagination || null);
      }
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load settlement data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageSettlements) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageSettlements, tab, historyParams]);

  // Real-time: refresh the due list whenever any commission gets
  // settled (e.g. by another admin), so a stale "Settle Commission"
  // button never gets clicked on an already-settled payment.
  useEffect(() => {
    if (!socket || !canManageSettlements) return undefined;

    const handleSettled = () => load();
    socket.on(SOCKET_EVENTS.COMMISSION_SETTLED, handleSettled);

    return () => {
      socket.off(SOCKET_EVENTS.COMMISSION_SETTLED, handleSettled);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, canManageSettlements, tab]);

  const handleSettle = async (payment) => {
    const confirmed = window.confirm(
      `Settle ${formatMoney(payment.commissionAmount)} commission for this payment?`
    );
    if (!confirmed) return;

    setActionError("");
    setSettlingId(payment.paymentId);
    try {
      await settlementService.settleCommission(payment.paymentId, {
        notes: "Cash commission collected",
      });
      // Optimistically drop it from the due list, then re-sync with server.
      setDuePayments((prev) => prev.filter((p) => p.paymentId !== payment.paymentId));
      load();
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not settle this commission.");
    } finally {
      setSettlingId(null);
    }
  };

  if (!canManageSettlements) {
    return (
      <p className="text-sm text-slate-500">
        You need the &quot;manage_settlements&quot; permission to view commission settlement.
      </p>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setTab("due")}
          className={`rounded-full border px-3 py-1 text-sm transition ${
            tab === "due"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 text-slate-600 hover:border-slate-400"
          }`}
        >
          Commission Due
        </button>
        <button
          onClick={() => setTab("history")}
          className={`rounded-full border px-3 py-1 text-sm transition ${
            tab === "history"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 text-slate-600 hover:border-slate-400"
          }`}
        >
          Settlement History
        </button>
      </div>

      {tab === "history" && (
        <div className="mb-4 flex flex-wrap gap-2">
          {["", "completed", "pending", "cancelled"].map((s) => (
            <button
              key={s || "all"}
              onClick={() => setStatusFilter(s)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                statusFilter === s
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 text-slate-600 hover:border-slate-400"
              }`}
            >
              {s ? s[0].toUpperCase() + s.slice(1) : "All"}
            </button>
          ))}
        </div>
      )}

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
      {actionError && <p className="mb-3 text-sm text-red-600">{actionError}</p>}

      {!loading && !loadError && tab === "due" && duePayments.length === 0 && (
        <p className="text-sm text-slate-500">No cash commission currently due for settlement.</p>
      )}

      {!loading && !loadError && tab === "due" && duePayments.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Payment</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Worker</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Amount</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Method</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Commission</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Status</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {duePayments.map((p) => (
                <tr key={p.paymentId}>
                  <td className="px-4 py-2 font-mono text-xs text-slate-500">{p.paymentId.slice(-8)}</td>
                  <td className="px-4 py-2 text-slate-700">{p.worker?.name || "—"}</td>
                  <td className="px-4 py-2 text-slate-700">{formatMoney(p.amount)}</td>
                  <td className="px-4 py-2 capitalize text-slate-700">{p.paymentMethod}</td>
                  <td className="px-4 py-2 text-slate-700">{formatMoney(p.commissionAmount)}</td>
                  <td className="px-4 py-2">
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-700">
                      Due
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => handleSettle(p)}
                      disabled={settlingId === p.paymentId}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      {settlingId === p.paymentId ? "Settling…" : "Settle Commission"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !loadError && tab === "history" && history.length === 0 && (
        <p className="text-sm text-slate-500">No settlements match these filters.</p>
      )}

      {!loading && !loadError && tab === "history" && history.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Payment</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Worker</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Amount</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Status</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Settled By</th>
                <th className="px-4 py-2 text-left font-medium text-slate-500">Settled At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2 font-mono text-xs text-slate-500">
                    {String(s.paymentId).slice(-8)}
                  </td>
                  <td className="px-4 py-2 text-slate-700">{s.worker?.name || "—"}</td>
                  <td className="px-4 py-2 text-slate-700">{formatMoney(s.amount)}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_BADGE[s.status] || ""}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-slate-700">{s.settledByName || "—"}</td>
                  <td className="px-4 py-2 text-slate-500">{formatDateTime(s.settledAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.total > 0 && (
        <p className="mt-3 text-xs text-slate-400">
          Showing {pagination.page} of {pagination.totalPages || 1} page(s) · {pagination.total} total
        </p>
      )}
    </div>
  );
}

export default SettlementPanel;
