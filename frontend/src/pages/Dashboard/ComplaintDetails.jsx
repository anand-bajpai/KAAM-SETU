import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import * as complaintService from "../../services/complaintService";
import {
  COMPLAINT_STATUS_BADGE,
  COMPLAINT_STATUS_LABEL,
  COMPLAINT_PRIORITY_BADGE,
  COMPLAINT_PRIORITIES,
  NEXT_STATUS_OPTIONS,
  RESOLVABLE_STATUSES,
} from "../../components/dashboard/complaintStatus";

/**
 * PHASE 9C — complaint detail page. One component serves three
 * audiences, matched to spec sections 30-31:
 *   - customer/worker: read-only view of their own complaint
 *   - admin/super_admin (with manage_complaints): full detail +
 *     assign / change priority / change status / resolve / close
 *
 * Which fetch + which actions are available is driven entirely by
 * `user.role` — the backend independently re-enforces every
 * permission/scope check regardless of what this page shows.
 */
function ComplaintDetails() {
  const { complaintId } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageComplaints = isSuperAdmin || permissions.includes("manage_complaints");

  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [adminIdInput, setAdminIdInput] = useState("");
  const [resolutionInput, setResolutionInput] = useState("");
  const [showResolveForm, setShowResolveForm] = useState(false);

  const backLink = isAdmin ? "/admin/complaints" : "/complaints";

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { complaint: c } =
        isAdmin && canManageComplaints
          ? await complaintService.getAdminComplaint(complaintId)
          : await complaintService.getComplaint(complaintId);
      setComplaint(c);
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load this complaint.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin && !canManageComplaints) {
      setLoading(false);
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complaintId]);

  const runAction = async (fn, successMessage) => {
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      const { complaint: updated } = await fn();
      setComplaint(updated);
      setActionMessage(successMessage);
      setShowResolveForm(false);
      setResolutionInput("");
    } catch (err) {
      setActionError(err?.response?.data?.message || "That action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = () => {
    if (!adminIdInput.trim()) {
      setActionError("Enter an admin id to assign this complaint to.");
      return;
    }
    runAction(
      () => complaintService.assignComplaint(complaintId, adminIdInput.trim()),
      "Complaint assigned."
    );
  };

  const handleStatusChange = (nextStatus) => {
    runAction(() => complaintService.updateComplaintStatus(complaintId, nextStatus), `Status updated to '${nextStatus}'.`);
  };

  const handlePriorityChange = (e) => {
    const priority = e.target.value;
    if (!priority) return;
    runAction(() => complaintService.updateComplaintPriority(complaintId, priority), "Priority updated.");
  };

  const handleResolve = () => {
    if (!resolutionInput.trim()) {
      setActionError("Enter a resolution note.");
      return;
    }
    runAction(() => complaintService.resolveComplaint(complaintId, resolutionInput.trim()), "Complaint resolved.");
  };

  if (isAdmin && !canManageComplaints) {
    return (
      <DashboardShell title="Complaint details">
        <p className="text-sm text-slate-500">
          You need the &quot;manage_complaints&quot; permission to view this complaint.
        </p>
      </DashboardShell>
    );
  }

  const nextStatuses = complaint ? NEXT_STATUS_OPTIONS[complaint.status] || [] : [];
  const canResolve = complaint && RESOLVABLE_STATUSES.includes(complaint.status);

  return (
    <DashboardShell title="Complaint details">
      <Link to={backLink} className="mb-4 inline-block text-sm text-slate-500 hover:text-slate-800">
        ← Back to complaints
      </Link>

      {loading && <p className="text-sm text-slate-500">Loading complaint…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}

      {complaint && (
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">{complaint.subject}</h2>
              <div className="flex gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_STATUS_BADGE[complaint.status] || ""}`}>
                  {COMPLAINT_STATUS_LABEL[complaint.status] || complaint.status}
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${COMPLAINT_PRIORITY_BADGE[complaint.priority] || ""}`}>
                  {complaint.priority}
                </span>
              </div>
            </div>

            <p className="mb-3 whitespace-pre-wrap text-sm text-slate-700">{complaint.description}</p>

            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Category</dt>
                <dd className="capitalize text-slate-800">{complaint.category}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Booking</dt>
                <dd className="text-slate-800">
                  {complaint.booking?.category} · {complaint.booking?.city} · {complaint.booking?.status}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Customer</dt>
                <dd className="text-slate-800">
                  {complaint.user?.name || "—"} {complaint.user?.phone ? `· ${complaint.user.phone}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Worker</dt>
                <dd className="text-slate-800">{complaint.worker?.name || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Assigned admin</dt>
                <dd className="text-slate-800">{complaint.assignedTo?.name || "Unassigned"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Created</dt>
                <dd className="text-slate-800">{new Date(complaint.createdAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Last updated</dt>
                <dd className="text-slate-800">{new Date(complaint.updatedAt).toLocaleString()}</dd>
              </div>
              {complaint.resolvedAt && (
                <div>
                  <dt className="text-slate-500">Resolved</dt>
                  <dd className="text-slate-800">{new Date(complaint.resolvedAt).toLocaleString()}</dd>
                </div>
              )}
              {complaint.closedAt && (
                <div>
                  <dt className="text-slate-500">Closed</dt>
                  <dd className="text-slate-800">{new Date(complaint.closedAt).toLocaleString()}</dd>
                </div>
              )}
            </dl>

            {complaint.resolution && (
              <div className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
                <p className="font-medium">Resolution</p>
                <p className="whitespace-pre-wrap">{complaint.resolution}</p>
              </div>
            )}

            {complaint.paymentInfo && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="mb-1 font-medium text-slate-900">Payment info (read-only)</p>
                <p>Amount: ₹{complaint.paymentInfo.amount}</p>
                <p>Method: {complaint.paymentInfo.paymentMethod}</p>
                <p>Status: {complaint.paymentInfo.paymentStatus}</p>
                {complaint.paymentInfo.transactionId && <p>Reference: {complaint.paymentInfo.transactionId}</p>}
              </div>
            )}

            {complaint.relatedReview && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="mb-1 font-medium text-slate-900">Related review</p>
                <p>Rating: {complaint.relatedReview.rating} / 5</p>
                {complaint.relatedReview.comment && <p>&quot;{complaint.relatedReview.comment}&quot;</p>}
              </div>
            )}
          </div>

          {actionMessage && <p className="text-sm text-green-600">{actionMessage}</p>}
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}

          {isAdmin && canManageComplaints && (
            <div className="rounded-lg border border-slate-200 p-4">
              <h3 className="mb-3 font-semibold text-slate-900">Admin actions</h3>

              <div className="mb-4 flex flex-wrap items-end gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Assign to admin (id)</label>
                  <input
                    value={adminIdInput}
                    onChange={(e) => setAdminIdInput(e.target.value)}
                    placeholder="Admin user id"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAssign}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Assign
                </button>
              </div>

              <div className="mb-4 flex flex-wrap items-end gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Priority</label>
                  <select
                    value={complaint.priority}
                    onChange={handlePriorityChange}
                    disabled={busy || complaint.status === "closed"}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
                  >
                    {COMPLAINT_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {nextStatuses.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {nextStatuses.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusChange(s)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      Move to &quot;{COMPLAINT_STATUS_LABEL[s] || s}&quot;
                    </button>
                  ))}
                </div>
              )}

              {canResolve && (
                <div className="border-t border-slate-100 pt-4">
                  {!showResolveForm ? (
                    <button
                      type="button"
                      onClick={() => setShowResolveForm(true)}
                      className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
                    >
                      Resolve complaint
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        value={resolutionInput}
                        onChange={(e) => setResolutionInput(e.target.value)}
                        placeholder="Describe how this was resolved…"
                        rows={3}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleResolve}
                          className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60"
                        >
                          {busy ? "Saving…" : "Confirm resolution"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowResolveForm(false)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}

export default ComplaintDetails;
