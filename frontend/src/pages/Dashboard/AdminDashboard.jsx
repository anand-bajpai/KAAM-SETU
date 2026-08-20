import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import DashboardShell from "./DashboardShell";
import OperationalDashboardPanel from "../../components/dashboard/OperationalDashboardPanel";
import WorkerManagementPanel from "../../components/dashboard/WorkerManagementPanel";
import BookingManagementPanel from "../../components/dashboard/BookingManagementPanel";
import SettlementPanel from "../../components/dashboard/SettlementPanel";
import FinancialDashboardPanel from "../../components/dashboard/FinancialDashboardPanel";
import AdminServiceManagement from "../../components/dashboard/AdminServiceManagement";

function AdminDashboard() {
  const { user } = useAuth();

  const managedCities = user?.adminProfile?.managedCities || [];
  const permissions = user?.adminProfile?.permissions || [];

  return (
    <DashboardShell title="Admin dashboard">
      {/* PHASE 9D — operational dashboard + analytics */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Operational overview</h2>
      <p className="mb-4 text-sm text-slate-500">
        Restricted to your managed cities. Requires the view_dashboard permission.
      </p>
      <OperationalDashboardPanel />

      <div className="mb-8 mt-12 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Managed cities
          </h2>
          {managedCities.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {managedCities.map((city) => (
                <li key={city} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">
                  {city}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No cities assigned yet — contact a super admin.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Permissions
          </h2>
          {permissions.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {permissions.map((p) => (
                <li key={p} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">
                  {p}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No permissions assigned yet.</p>
          )}
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-slate-900" id="workers">
        Worker management
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Restricted to workers inside your managed cities. Actions follow the pending → under review
        → approved/rejected → suspended workflow.
      </p>

      <WorkerManagementPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900">Bookings</h2>
      <p className="mb-4 text-sm text-slate-500">
        Restricted to bookings inside your managed cities. Filter by status or city below.
      </p>
      <BookingManagementPanel />

      <div className="mb-4 mt-3">
        <Link
          to="/admin/bookings"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Open booking operations →
        </Link>
        <p className="mt-2 text-xs text-slate-500">
          Search, paginate, and act on individual bookings — find/assign/reassign a worker, or cancel
          a booking.
        </p>
      </div>


      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900">Cash commission settlement</h2>
      <p className="mb-4 text-sm text-slate-500">
        Restricted to workers/bookings inside your managed cities. Settle outstanding cash commission
        and review settlement history.
      </p>
      <SettlementPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="financial">
        Financial overview
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Restricted to workers/bookings inside your managed cities.
      </p>
      <FinancialDashboardPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="services">
        Services &amp; categories
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide catalog — not restricted to your managed cities. Requires the manage_categories /
        manage_services permission.
      </p>
      <AdminServiceManagement />

      {/* PHASE 9C — complaint + dispute management */}
      <div className="mb-4 mt-12">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Complaints & disputes</h2>
        <p className="mb-4 text-sm text-slate-500">
          Restricted to complaints inside your managed cities. Requires the manage_complaints permission.
        </p>
        <Link
          to="/admin/complaints"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Open complaint operations →
        </Link>
        <p className="mt-2 text-xs text-slate-500">
          Review, assign, prioritize, and resolve customer/worker complaints.
        </p>
      </div>
    </DashboardShell>
  );
}

export default AdminDashboard;
