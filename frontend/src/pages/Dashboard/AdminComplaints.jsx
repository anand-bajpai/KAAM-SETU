import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import * as complaintService from "../../services/complaintService";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  COMPLAINT_STATUS_BADGE,
  COMPLAINT_STATUS_LABEL,
  COMPLAINT_PRIORITY_BADGE,
} from "../../components/dashboard/complaintStatus";

/**
 * PHASE 9C — admin complaint operations center. Same shape/conventions
 * as pages/Dashboard/AdminBookings.jsx (Phase 9B): paginated, filtered,
 * scoped server-side to the admin's managedCities (super_admin sees
 * everything).
 */
const PAGE_SIZE = 20;

function AdminComplaints() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageComplaints = isSuperAdmin || permissions.includes("manage_complaints");

  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [page, setPage] = useState(1);

  const [complaints, setComplaints] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const params = useMemo(() => {
    const p = { page, limit: PAGE_SIZE };
    if (status) p.status = status;
    if (priority) p.priority = priority;
    if (category) p.category = category;
    if (city.trim()) p.city = city.trim();
    return p;
  }, [status, priority, category, city, page]);

  useEffect(() => {
    if (!canManageComplaints) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    complaintService
      .getAdminComplaints(params)
      .then((data) => {
        if (cancelled) return;
        setComplaints(data.complaints || []);
        setPagination(data.pagination || null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.message || "Could not load complaints.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageComplaints, params]);

  const updateFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  if (!canManageComplaints) {
    return (
      <DashboardShell title="Complaints">
        <p className="text-sm text-slate-500">
          You need the &quot;manage_complaints&quot; permission to view complaint operations.
        </p>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell title="Complaints">
      <p className="mb-6 text-sm text-slate-500">
        {isSuperAdmin
          ? "Platform-wide — every complaint across every city."
          : "Restricted to complaints inside your managed cities."}
      </p>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <select
          value={status}
          onChange={(e) => updateFilter(setStatus)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          <option value="">All statuses</option>
          {COMPLAINT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {COMPLAINT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          value={priority}
          onChange={(e) => updateFilter(setPriority)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          <option value="">All priorities</option>
          {COMPLAINT_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => updateFilter(setCategory)(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          <option value="">All categories</option>
          {COMPLAINT_CATEGORIES.map((c) => (
            <option key={c} value={c} className="capitalize">
              {c}
            </option>
          ))}
        </select>
        <input
          value={city}
          onChange={(e) => updateFilter(setCity)(e.target.value)}
          placeholder="City…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
      </div>

      {loading && <p className="text-sm text-slate-500">Loading complaints…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && complaints.length === 0 && (
        <p className="text-sm text-slate-500">No complaints match these filters.</p>
      )}

      <ul className="space-y-3">
        {complaints.map((c) => (
          <li key={c._id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{c.subject}</p>
                <p className="mt-1 text-xs capitalize text-slate-500">
                  {c.category} · {c.booking?.city || "—"}
                </p>
                <p className="text-xs text-slate-500">
                  Customer: {c.user?.name || "—"} · Worker: {c.worker?.name || "—"}
                </p>
                <p className="text-xs text-slate-400">
                  Assigned: {c.assignedTo?.name || "Unassigned"} · {new Date(c.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_STATUS_BADGE[c.status] || ""}`}>
                  {COMPLAINT_STATUS_LABEL[c.status] || c.status}
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_PRIORITY_BADGE[c.priority] || ""}`}>
                  {c.priority}
                </span>
                <Link
                  to={`/admin/complaints/${c._id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  View / manage
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </DashboardShell>
  );
}

export default AdminComplaints;
