import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import apiClient from "../../services/api";
import * as authService from "../../services/authService";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import DashboardShell from "./DashboardShell";
import WorkerJobsPanel from "../../components/dashboard/WorkerJobsPanel";
import WorkerEarningsSummary from "../../components/dashboard/WorkerEarningsSummary";
import WorkerEarningsHistory from "../../components/dashboard/WorkerEarningsHistory";
import WorkerBalanceCard from "../../components/dashboard/WorkerBalanceCard";
import ReviewList from "../../components/reviews/ReviewList";

const STATUS_COPY = {
  pending: {
    label: "Pending review",
    className: "bg-amber-100 text-amber-800",
    message: "Your profile is waiting for an admin to review it. You can't accept jobs yet.",
  },
  under_review: {
    label: "Under review",
    className: "bg-blue-100 text-blue-800",
    message: "An admin is currently reviewing your profile.",
  },
  approved: {
    label: "Approved",
    className: "bg-green-100 text-green-800",
    message: "You're verified and can accept jobs.",
  },
  rejected: {
    label: "Rejected",
    className: "bg-red-100 text-red-800",
    message: "Your application was rejected. Contact support if you think this is a mistake.",
  },
  suspended: {
    label: "Suspended",
    className: "bg-red-100 text-red-800",
    message: "Your account has been suspended and can't currently accept jobs.",
  },
};

function WorkerDashboard() {
  const { user, setUser } = useAuth();
  const { socket } = useSocket();
  const status = user?.workerProfile?.verificationStatus || "pending";
  const copy = STATUS_COPY[status] || STATUS_COPY.pending;
  const isAvailable = !!user?.workerProfile?.isAvailable;

  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");

  // Real-time: an admin approving/rejecting/suspending this worker should
  // update the status banner immediately. getMe() re-fetches the full,
  // authoritative user doc rather than trusting the socket payload alone.
  useEffect(() => {
    if (!socket || typeof setUser !== "function") return undefined;

    const handleVerificationChange = async () => {
      try {
        const { user: me } = await authService.getMe();
        setUser(me);
      } catch {
        // Best-effort — next getMe() elsewhere in the app will reconcile.
      }
    };

    socket.on(SOCKET_EVENTS.WORKER_APPROVED, handleVerificationChange);
    socket.on(SOCKET_EVENTS.WORKER_REJECTED, handleVerificationChange);
    socket.on(SOCKET_EVENTS.WORKER_SUSPENDED, handleVerificationChange);

    return () => {
      socket.off(SOCKET_EVENTS.WORKER_APPROVED, handleVerificationChange);
      socket.off(SOCKET_EVENTS.WORKER_REJECTED, handleVerificationChange);
      socket.off(SOCKET_EVENTS.WORKER_SUSPENDED, handleVerificationChange);
    };
  }, [socket, setUser]);

  const toggleAvailability = async () => {
    setError("");
    setUpdating(true);
    try {
      const { data } = await apiClient.patch("/workers/me/availability", {
        isAvailable: !isAvailable,
      });
      // Merge the updated workerProfile back into the auth context's user,
      // if the context exposes a setter — otherwise this still reflects
      // correctly on next getMe() refresh.
      if (typeof setUser === "function") {
        setUser(data.worker);
      }
    } catch (err) {
      setError(err?.response?.data?.message || "Could not update availability.");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <DashboardShell title="Worker dashboard" description={`Welcome, ${user?.name || "there"}.`}>
      <div className={`mb-6 inline-flex items-center rounded-full px-3 py-1 text-sm font-medium ${copy.className}`}>
        {copy.label}
      </div>
      <p className="text-slate-600">{copy.message}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">City</h2>
          <p className="text-slate-900">{user?.workerProfile?.city || "—"}</p>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Categories</h2>
          <p className="text-slate-900">{(user?.workerProfile?.categories || []).join(", ") || "—"}</p>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Rating</h2>
          <p className="text-slate-900">
            ⭐ {user?.workerProfile?.rating ?? 0} / 5{" "}
            <span className="text-sm text-slate-500">
              ({user?.workerProfile?.reviewCount ?? 0} review{(user?.workerProfile?.reviewCount ?? 0) === 1 ? "" : "s"})
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Completed jobs</h2>
          <p className="text-slate-900">{user?.workerProfile?.completedJobs ?? 0}</p>
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-slate-200 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Availability</h2>

        {status === "approved" ? (
          <>
            <p className="mb-3 text-sm text-slate-500">
              Currently: <span className="font-medium text-slate-900">{isAvailable ? "Available" : "Not available"}</span>
            </p>
            <button
              onClick={toggleAvailability}
              disabled={updating}
              className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition disabled:opacity-60 ${
                isAvailable ? "bg-red-600 hover:bg-red-700" : "bg-green-600 hover:bg-green-700"
              }`}
            >
              {updating ? "Updating…" : isAvailable ? "Go unavailable" : "Go available"}
            </button>
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          </>
        ) : (
          <p className="text-sm text-slate-500">
            Availability can only be set once your profile is approved.
          </p>
        )}
      </div>

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="earnings">
        Earnings
      </h2>
      <WorkerEarningsSummary />

      <h2 className="mb-3 mt-8 text-lg font-semibold text-slate-900" id="balance">
        Balance &amp; settlements
      </h2>
      <WorkerBalanceCard />

      <h2 className="mb-3 mt-8 text-lg font-semibold text-slate-900" id="earnings-history">
        Earnings history
      </h2>
      <WorkerEarningsHistory />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="jobs">
        Jobs
      </h2>
      <WorkerJobsPanel isApproved={status === "approved"} />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="reviews">
        Reviews
      </h2>
      {user?._id ? <ReviewList workerId={user._id} pageSize={5} /> : null}

      {/* PHASE 9C — complaint + dispute management */}
      <div className="mb-4 mt-12">
        <Link
          to="/complaints"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          My complaints →
        </Link>
        <p className="mt-2 text-xs text-slate-500">Raise a complaint about a booking, or check on one you've filed.</p>
      </div>
    </DashboardShell>
  );
}

export default WorkerDashboard;
