import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSocket } from "../../context/SocketContext";
import apiClient from "../../services/api";
import * as authService from "../../services/authService";
import { SOCKET_EVENTS } from "../../constants/socketEvents";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import WorkerOverview from "../../components/dashboard/WorkerOverview";
import { Panel, Tabs } from "../../components/dashboard/ui";
import { FiGrid, FiBriefcase, FiDollarSign, FiUser, FiZap, FiCamera } from "react-icons/fi";
import WorkerWorkSection from "../../components/dashboard/work/WorkerWorkSection";
import WorkerProfileHub from "../../components/dashboard/WorkerProfileHub";
import WorkerJobsPanel from "../../components/dashboard/WorkerJobsPanel";
import WorkerEarningsHistory from "../../components/dashboard/WorkerEarningsHistory";
import WorkerBalanceCard from "../../components/dashboard/WorkerBalanceCard";
import WorkerBottomNav from "../../components/dashboard/WorkerBottomNav";
import { useQuickJobs } from "../../components/dashboard/quickJobs/useQuickJobs";
import QuickJobAlert from "../../components/dashboard/quickJobs/QuickJobAlert";
import WorkerQuickJobs from "../../components/dashboard/quickJobs/WorkerQuickJobs";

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

  const quick = useQuickJobs();

  const sections = [
    {
      id: "overview",
      label: "Overview",
      icon: FiGrid,
      description: "Your status, earnings and performance at a glance.",
      render: () => (
        <WorkerOverview
          user={user}
          status={status}
          copy={copy}
          isAvailable={isAvailable}
          updating={updating}
          error={error}
          onToggle={toggleAvailability}
        />
      ),
    },
    {
      id: "quick",
      label: "Quick jobs",
      icon: FiZap,
      description: "Instant requests from customers. Accept while they are waiting for you.",
      render: () => (
        <Panel>
          <WorkerQuickJobs
            bookings={quick.bookings}
            loading={quick.loading}
            error={quick.error}
            onAccept={quick.accept}
            onDecline={quick.decline}
          />
        </Panel>
      ),
    },
    {
      id: "work",
      label: "My work",
      icon: FiCamera,
      description: "Show customers photos and short videos of finished jobs.",
      render: () => (
        <Panel>
          <WorkerWorkSection />
        </Panel>
      ),
    },
    {
      id: "jobs",
      label: "Jobs",
      icon: FiBriefcase,
      description: "Accept new requests, start work and mark jobs complete.",
      render: () => (
        <Panel>
          <WorkerJobsPanel isApproved={status === "approved"} />
        </Panel>
      ),
    },
    {
      id: "earnings",
      label: "Earnings",
      icon: FiDollarSign,
      description: "Your balance, payouts and every paid job.",
      render: () => <EarningsSection />,
    },
    {
      id: "profile",
      label: "My profile & records",
      icon: FiUser,
      description: "Your details, job history, reviews and complaints in one place.",
      render: () => <WorkerProfileHub user={user} />,
    },
  ];

  return (
    <>
      {/* Bottom padding keeps the last card clear of the phone tab bar. */}
      <div className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <AdminPanelLayout sections={sections} mobileTabs={false} />
      </div>
      <WorkerBottomNav quickCount={quick.pendingCount} />
      {quick.ringing && (
        <QuickJobAlert
          job={quick.ringing}
          onAccept={quick.accept}
          onDecline={quick.decline}
          onDismiss={quick.dismissRinging}
        />
      )}
    </>
  );
}

function EarningsSection() {
  const [tab, setTab] = useState("balance");
  return (
    <Panel>
      <Tabs
        tabs={[
          { id: "balance", label: "Balance & payouts" },
          { id: "history", label: "Earnings history" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "balance" ? <WorkerBalanceCard /> : <WorkerEarningsHistory />}
    </Panel>
  );
}

export default WorkerDashboard;
