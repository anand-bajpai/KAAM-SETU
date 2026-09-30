import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import * as settlementService from "../../services/settlementService";

const formatINR = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;
const formatDate = (value) => (value ? new Date(value).toLocaleString("en-IN") : "—");
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;

const STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-700",
  completed: "bg-green-100 text-green-700",
  cancelled: "bg-slate-200 text-slate-600",
};

const TABS = [
  { key: "balances", label: "Worker balances" },
  { key: "payouts", label: "Payouts" },
];

/**
 * Admin / super_admin view for paying workers their online earnings.
 * Amounts are never typed here — the server derives them; the admin may only
 * add an optional adjustment (with a reason), a transfer reference and notes.
 */
function WorkerPayoutsPanel() {
  const { user } = useAuth();
  const permissions = user?.adminProfile?.permissions || [];
  const canManage = user?.role === "super_admin" || permissions.includes("manage_settlements");

  const [tab, setTab] = useState("balances");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [form, setForm] = useState(null); // { workerId, name, availableAmount, adjustmentAmount, adjustmentReason }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (tab === "balances") {
        const res = await settlementService.getWorkerBalances({ page, limit: 10 });
        setRows(res.balances || []);
        setTotalPages(res.pagination?.totalPages || 0);
      } else {
        const params = { page, limit: 10 };
        if (statusFilter) params.status = statusFilter;
        const res = await settlementService.getPayouts(params);
        setRows(res.payouts || []);
        setTotalPages(res.pagination?.totalPages || 0);
      }
    } catch (err) {
      setError(errMsg(err, "Could not load payout data."));
    } finally {
      setLoading(false);
    }
  }, [tab, page, statusFilter]);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const switchTab = (key) => {
    setTab(key);
    setPage(1);
    setActionError("");
    setNotice("");
  };

  const submitCreate = async (event) => {
    event.preventDefault();
    setActionError("");
    setBusyId(form.workerId);
    try {
      const body = { workerId: form.workerId };
      const adj = Number(form.adjustmentAmount);
      if (form.adjustmentAmount !== "" && adj > 0) {
        body.adjustmentAmount = adj;
        body.adjustmentReason = form.adjustmentReason;
      }
      await settlementService.createPayout(body);
      setForm(null);
      setNotice("Payout created. Record the transfer reference once the money has been sent.");
      switchTab("payouts");
    } catch (err) {
      setActionError(errMsg(err, "Could not create the payout."));
    } finally {
      setBusyId(null);
    }
  };

  const handleComplete = async (payout) => {
    const reference = window.prompt(`Enter the bank/UPI transfer reference for ${formatINR(payout.netAmount)}:`);
    if (reference === null) return;
    setActionError("");
    setBusyId(payout.id);
    try {
      await settlementService.completePayout(payout.id, { reference });
      setNotice("Payout recorded as paid.");
      await load();
    } catch (err) {
      setActionError(errMsg(err, "Could not record this payout."));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (payout) => {
    if (!window.confirm("Cancel this pending payout? The earnings return to the worker's available balance.")) return;
    setActionError("");
    setBusyId(payout.id);
    try {
      await settlementService.cancelPayout(payout.id, { reason: "Cancelled by admin" });
      setNotice("Payout cancelled.");
      await load();
    } catch (err) {
      setActionError(errMsg(err, "Could not cancel this payout."));
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setActionError("");
    try {
      await settlementService.exportPayoutsCsv(statusFilter ? { status: statusFilter } : {});
    } catch (err) {
      setActionError(errMsg(err, "Could not export payouts."));
    } finally {
      setExporting(false);
    }
  };

  if (!canManage) {
    return <p className="text-sm text-slate-500">You need the &quot;manage_settlements&quot; permission to manage worker payouts.</p>;
  }

  const pill = (active) =>
    `rounded-full border px-3 py-1 text-sm transition ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-600 hover:border-slate-400"}`;
  const th = "px-4 py-2 text-left font-medium text-slate-500";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => switchTab(t.key)} className={pill(tab === t.key)}>
            {t.label}
          </button>
        ))}
        {tab === "payouts" && (
          <>
            {["", "pending", "completed", "cancelled"].map((s) => (
              <button key={s || "all"} onClick={() => { setStatusFilter(s); setPage(1); }} className={`${pill(statusFilter === s)} !text-xs`}>
                {s ? s[0].toUpperCase() + s.slice(1) : "All"}
              </button>
            ))}
            <button onClick={handleExport} disabled={exporting} className="ml-auto rounded border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-50">
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
          </>
        )}
      </div>

      {notice && <p className="mb-3 text-sm text-green-700" role="status">{notice}</p>}
      {actionError && <p className="mb-3 text-sm text-red-600" role="alert">{actionError}</p>}
      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}{" "}
          <button onClick={load} className="underline">Retry</button>
        </p>
      )}

      {!loading && !error && rows.length === 0 && (
        <p className="text-sm text-slate-500">
          {tab === "balances" ? "No worker has an unpaid balance from completed online jobs." : "No payouts found."}
        </p>
      )}

      {!loading && !error && rows.length > 0 && tab === "balances" && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                {["Worker", "Jobs", "Gross", "Commission", "Payable", "Oldest payment", "Action"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.workerId}>
                  <td className="px-4 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-slate-400">{r.email}</div></td>
                  <td className="px-4 py-2">{r.paymentCount}</td>
                  <td className="px-4 py-2">{formatINR(r.grossAmount)}</td>
                  <td className="px-4 py-2">{formatINR(r.commissionAmount)}</td>
                  <td className="px-4 py-2 font-semibold text-green-700">{formatINR(r.availableAmount)}</td>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(r.oldestPaidAt)}</td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => setForm({ workerId: r.workerId, name: r.name, availableAmount: r.availableAmount, adjustmentAmount: "", adjustmentReason: "" })}
                      className="rounded bg-slate-900 px-3 py-1 text-xs text-white hover:bg-slate-700"
                    >
                      Create payout
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && rows.length > 0 && tab === "payouts" && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                {["Created", "Worker", "Jobs", "Earnings", "Adjustment", "Net", "Status", "Reference", "Action"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(p.createdAt)}</td>
                  <td className="px-4 py-2">{p.worker?.name || "—"}</td>
                  <td className="px-4 py-2">{p.paymentCount}</td>
                  <td className="px-4 py-2">{formatINR(p.workerAmount)}</td>
                  <td className="px-4 py-2" title={p.adjustmentReason || ""}>{p.adjustmentAmount ? `−${formatINR(p.adjustmentAmount)}` : "—"}</td>
                  <td className="px-4 py-2 font-medium">{formatINR(p.netAmount)}</td>
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_BADGE[p.status] || ""}`}>{p.status}</span></td>
                  <td className="px-4 py-2">{p.reference || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {p.status === "pending" ? (
                      <>
                        <button disabled={busyId === p.id} onClick={() => handleComplete(p)} className="mr-2 rounded bg-green-700 px-3 py-1 text-xs text-white hover:bg-green-800 disabled:opacity-50">Record paid</button>
                        <button disabled={busyId === p.id} onClick={() => handleCancel(p)} className="rounded border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:border-slate-400 disabled:opacity-50">Cancel</button>
                      </>
                    ) : "—"}
                  </td>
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

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="payout-dialog-title">
          <form onSubmit={submitCreate} className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
            <h3 id="payout-dialog-title" className="mb-1 text-lg font-semibold">Create payout for {form.name}</h3>
            <p className="mb-4 text-sm text-slate-500">
              All currently payable earnings ({formatINR(form.availableAmount)}) are included. The final amount is calculated by the server.
            </p>
            <label className="mb-3 block text-sm">
              <span className="mb-1 block text-slate-600">Adjustment / deduction (optional, ₹)</span>
              <input type="number" min="0" step="0.01" value={form.adjustmentAmount} onChange={(e) => setForm({ ...form, adjustmentAmount: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-2" />
            </label>
            {Number(form.adjustmentAmount) > 0 && (
              <label className="mb-3 block text-sm">
                <span className="mb-1 block text-slate-600">Reason for adjustment (required)</span>
                <input type="text" required maxLength={300} value={form.adjustmentReason} onChange={(e) => setForm({ ...form, adjustmentReason: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-2" />
              </label>
            )}
            {actionError && <p className="mb-3 text-sm text-red-600" role="alert">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setForm(null); setActionError(""); }} className="rounded border border-slate-300 px-4 py-2 text-sm">Close</button>
              <button type="submit" disabled={busyId === form.workerId} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
                {busyId === form.workerId ? "Creating…" : "Create payout"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default WorkerPayoutsPanel;
