import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import RaiseComplaintForm from "../../components/dashboard/RaiseComplaintForm";
import MyComplaintsPanel from "../../components/dashboard/MyComplaintsPanel";

/**
 * PHASE 9C — "My Complaints" page. Used by BOTH the customer ("user")
 * and worker roles — the only difference between the two is which
 * booking list RaiseComplaintForm pulls from (see that component); the
 * list/detail views underneath are identical since the backend already
 * scopes GET /complaints/me to the logged-in user regardless of role.
 */
function MyComplaints() {
  const { user } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <DashboardShell title="My complaints">
      <p className="mb-6 text-sm text-slate-500">
        Raise a complaint about a booking, and track its status here.
      </p>

      <RaiseComplaintForm role={user?.role} onCreated={() => setRefreshKey((k) => k + 1)} />

      <h2 className="mb-3 mt-10 text-lg font-semibold text-slate-900">Your complaints</h2>
      <MyComplaintsPanel refreshKey={refreshKey} />
    </DashboardShell>
  );
}

export default MyComplaints;
