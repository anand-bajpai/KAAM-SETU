import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as complaintService from "../../services/complaintService";
import {
  COMPLAINT_STATUSES,
  COMPLAINT_STATUS_BADGE,
  COMPLAINT_STATUS_LABEL,
  COMPLAINT_PRIORITY_BADGE,
} from "./complaintStatus";

/**
 * PHASE 9C — a customer's or worker's own complaint list (GET
 * /complaints/me). Shared between pages/Dashboard/MyComplaints.jsx
 * (customer) and the worker dashboard — the backend already scopes
 * the result to the logged-in user, so this component doesn't need to
 * know or care which role is viewing it.
 */
function MyComplaintsPanel({ refreshKey }) {
  const [status, setStatus] = useState("");
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    complaintService
      .getMyComplaints(status ? { status } : {})
      .then((data) => {
        if (cancelled) return;
        setComplaints(data.complaints || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.message || "Could not load your complaints.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, refreshKey]);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        >
          <option value="">All statuses</option>
          {COMPLAINT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {COMPLAINT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading complaints…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && complaints.length === 0 && (
        <p className="text-sm text-slate-500">No complaints yet.</p>
      )}

      <ul className="space-y-3">
        {complaints.map((c) => (
          <li key={c._id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{c.subject}</p>
                <p className="mt-1 text-xs capitalize text-slate-500">{c.category}</p>
                <p className="text-xs text-slate-400">{new Date(c.createdAt).toLocaleString()}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_STATUS_BADGE[c.status] || ""}`}>
                  {COMPLAINT_STATUS_LABEL[c.status] || c.status}
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_PRIORITY_BADGE[c.priority] || ""}`}>
                  {c.priority}
                </span>
                <Link
                  to={`/complaints/${c._id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  View details
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default MyComplaintsPanel;
