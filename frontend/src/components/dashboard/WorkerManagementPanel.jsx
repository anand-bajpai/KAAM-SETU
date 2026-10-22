import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import apiClient from "../../services/api";
import { SOCKET_EVENTS } from "../../constants/socketEvents";

/**
 * Worker management UI shared by AdminDashboard and SuperAdminDashboard.
 *
 * Backend is the real authorization layer (GET/PATCH /workers... already
 * enforce role, permission, and city-scope rules) — this component just
 * mirrors the VERIFICATION_TRANSITIONS state machine so we don't render
 * buttons the API would reject anyway.
 */

const TABS = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "under_review", label: "Under review" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "suspended", label: "Suspended" },
];

// Mirrors backend VERIFICATION_TRANSITIONS (worker.controller.js) — kept in
// sync manually since the frontend doesn't share code with the backend.
const NEXT_ACTIONS = {
  pending: [{ status: "under_review", label: "Mark under review", tone: "blue" }],
  under_review: [
    { status: "approved", label: "Approve", tone: "green" },
    { status: "rejected", label: "Reject", tone: "red" },
  ],
  approved: [{ status: "suspended", label: "Suspend", tone: "red" }],
  suspended: [{ status: "approved", label: "Reactivate", tone: "green" }],
  rejected: [],
};

const STATUS_BADGE = {
  pending: "bg-amber-100 text-amber-800",
  under_review: "bg-blue-100 text-blue-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
  suspended: "bg-red-100 text-red-800",
};

const TONE_CLASSES = {
  green: "bg-green-600 hover:bg-green-700",
  red: "bg-red-600 hover:bg-red-700",
  blue: "bg-blue-600 hover:bg-blue-700",
};

const DOCUMENT_LABELS = {
  aadhaar: "Aadhaar card",
  pan: "PAN card",
  certificate: "Skill certificate",
};

/**
 * Verification documents for one worker. Loaded only when an admin opens
 * it. Each file opens through a short-lived signed link from the server.
 */
function WorkerDocumentsList({ workerId }) {
  const [state, setState] = useState({ loading: true, error: "", documents: [] });

  useEffect(() => {
    let active = true;
    apiClient
      .get(`/workers/${workerId}/documents`)
      .then(({ data }) => active && setState({ loading: false, error: "", documents: data.documents || [] }))
      .catch((err) => {
        if (active) {
          setState({
            loading: false,
            error: err?.response?.data?.message || "Could not load documents.",
            documents: [],
          });
        }
      });
    return () => {
      active = false;
    };
  }, [workerId]);

  if (state.loading) return <p className="mt-3 text-xs text-slate-500">Loading documents…</p>;
  if (state.error) return <p className="mt-3 text-xs text-red-600">{state.error}</p>;

  const byType = Object.fromEntries(state.documents.map((d) => [d.docType, d]));
  return (
    <ul className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3">
      {Object.entries(DOCUMENT_LABELS).map(([docType, label]) => {
        const doc = byType[docType];
        return (
          <li key={docType} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-700">{label}</span>
            {doc ? (
              doc.downloadUrl ? (
                <a
                  href={doc.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-orange-600 hover:underline"
                >
                  View · uploaded {new Date(doc.uploadedAt).toLocaleDateString("en-IN")}
                </a>
              ) : (
                <span className="text-xs text-slate-500">Uploaded (link unavailable)</span>
              )
            ) : (
              <span className="text-xs text-slate-400">Not uploaded</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function WorkerManagementPanel() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const isSuperAdmin = user?.role === "super_admin";
  const permissions = user?.adminProfile?.permissions || [];
  const canManageWorkers = isSuperAdmin || permissions.includes("manage_workers");
  const canVerifyWorkers = isSuperAdmin || permissions.includes("verify_workers");

  const [statusTab, setStatusTab] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actioningId, setActioningId] = useState(null);
  const [openDocsId, setOpenDocsId] = useState(null);

  const params = useMemo(() => {
    const p = {};
    if (statusTab) p.status = statusTab;
    if (cityFilter.trim()) p.city = cityFilter.trim();
    if (categoryFilter.trim()) p.category = categoryFilter.trim();
    return p;
  }, [statusTab, cityFilter, categoryFilter]);

  const loadWorkers = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await apiClient.get("/workers", { params });
      setWorkers(data.workers || []);
    } catch (err) {
      setLoadError(err?.response?.data?.message || "Could not load workers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageWorkers) loadWorkers();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageWorkers, params]);

  // Real-time: a new worker registration lands in this admin's scope
  // (backend already filters by managedCities — see
  // notifyAdminsForCity in backend/src/services/notification.service.js)
  // — just re-fetch rather than trying to splice one row in, since the
  // current filters/tab may or may not include the new worker.
  useEffect(() => {
    if (!socket || !canManageWorkers) return undefined;

    const handleNewVerification = () => loadWorkers();
    socket.on(SOCKET_EVENTS.WORKER_VERIFICATION_REQUIRED, handleNewVerification);

    return () => {
      socket.off(SOCKET_EVENTS.WORKER_VERIFICATION_REQUIRED, handleNewVerification);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, canManageWorkers, params]);

  const handleTransition = async (workerId, status) => {
    setActionError("");
    setActioningId(workerId);
    try {
      const { data } = await apiClient.patch(`/workers/${workerId}/verification`, { status });
      setWorkers((prev) => prev.map((w) => (w._id === workerId ? data.worker : w)));
    } catch (err) {
      setActionError(err?.response?.data?.message || "Action failed.");
    } finally {
      setActioningId(null);
    }
  };

  if (!canManageWorkers) {
    return (
      <p className="text-sm text-slate-500">
        You need the &quot;manage_workers&quot; permission to view worker management.
      </p>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.key || "all"}
            onClick={() => setStatusTab(tab.key)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              statusTab === tab.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          placeholder="Filter by city…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <input
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          placeholder="Filter by category…"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
      </div>

      {loading && <p className="text-sm text-slate-500">Loading…</p>}
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
      {actionError && <p className="mb-2 text-sm text-red-600">{actionError}</p>}

      {!loading && !loadError && workers.length === 0 && (
        <p className="text-sm text-slate-500">No workers match these filters.</p>
      )}

      <ul className="space-y-3">
        {workers.map((worker) => {
          const status = worker.workerProfile?.verificationStatus || "pending";
          const actions = NEXT_ACTIONS[status] || [];

          return (
            <li key={worker._id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-900">{worker.name}</p>
                  <p className="text-sm text-slate-500">
                    {worker.email} · {worker.workerProfile?.city} ·{" "}
                    {(worker.workerProfile?.categories || []).join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Rating {worker.workerProfile?.rating ?? 0} · {worker.workerProfile?.completedJobs ?? 0}{" "}
                    completed jobs · {worker.workerProfile?.isAvailable ? "Available" : "Not available"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_BADGE[status] || ""}`}>
                    {status.replace("_", " ")}
                  </span>

                  <button
                    type="button"
                    onClick={() => setOpenDocsId((id) => (id === worker._id ? null : worker._id))}
                    aria-expanded={openDocsId === worker._id}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    {openDocsId === worker._id ? "Hide documents" : "Documents"}
                  </button>

                  {canVerifyWorkers &&
                    actions.map((action) => (
                      <button
                        key={action.status}
                        disabled={actioningId === worker._id}
                        onClick={() => handleTransition(worker._id, action.status)}
                        className={`rounded-lg px-3 py-1.5 text-sm font-medium text-white transition disabled:opacity-60 ${
                          TONE_CLASSES[action.tone]
                        }`}
                      >
                        {actioningId === worker._id ? "…" : action.label}
                      </button>
                    ))}

                  {canVerifyWorkers && actions.length === 0 && (
                    <span className="text-xs text-slate-400">No further action</span>
                  )}
                  {!canVerifyWorkers && (
                    <span className="text-xs text-slate-400">No verify permission</span>
                  )}
                </div>
              </div>
              {openDocsId === worker._id && <WorkerDocumentsList workerId={worker._id} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default WorkerManagementPanel;
