import {
  FiAlertCircle,
  FiCalendar,
  FiCreditCard,
  FiGrid,
  FiLayers,
  FiPieChart,
  FiSend,
  FiUsers,
} from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import OperationalDashboardPanel from "../../components/dashboard/OperationalDashboardPanel";
import WorkerManagementPanel from "../../components/dashboard/WorkerManagementPanel";
import BookingManagementPanel from "../../components/dashboard/BookingManagementPanel";
import SettlementPanel from "../../components/dashboard/SettlementPanel";
import WorkerPayoutsPanel from "../../components/dashboard/WorkerPayoutsPanel";
import FinancialDashboardPanel from "../../components/dashboard/FinancialDashboardPanel";
import AdminServiceManagement from "../../components/dashboard/AdminServiceManagement";
import { CtaCard, Panel } from "../../components/dashboard/ui";

function Chips({ items, empty }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize text-slate-700">
          {item.replace(/_/g, " ")}
        </li>
      ))}
    </ul>
  );
}

function AdminDashboard() {
  const { user } = useAuth();

  const managedCities = user?.adminProfile?.managedCities || [];
  const permissions = user?.adminProfile?.permissions || [];

  const sections = [
    {
      id: "overview",
      label: "Overview",
      icon: FiGrid,
      description: "Restricted to your managed cities. Requires the view_dashboard permission.",
      render: () => (
        <div className="space-y-4 sm:space-y-5">
          <OperationalDashboardPanel />
          <div className="grid gap-4 sm:gap-5 md:grid-cols-2">
            <Panel title="Managed cities">
              <Chips items={managedCities} empty="No cities assigned yet — contact a super admin." />
            </Panel>
            <Panel title="Your permissions">
              <Chips items={permissions} empty="No permissions assigned yet." />
            </Panel>
          </div>
        </div>
      ),
    },
    {
      id: "workers",
      label: "Workers",
      icon: FiUsers,
      description: "Workers inside your managed cities (pending → under review → approved/rejected → suspended).",
      render: () => (
        <Panel>
          <WorkerManagementPanel />
        </Panel>
      ),
    },
    {
      id: "bookings",
      label: "Bookings",
      icon: FiCalendar,
      description: "Bookings inside your managed cities. Filter by status or city.",
      render: () => (
        <div className="space-y-4">
          <Panel>
            <BookingManagementPanel />
          </Panel>
          <CtaCard
            to="/admin/bookings"
            title="Booking operations"
            text="Search, paginate and act on individual bookings — assign or reassign a worker, or cancel."
            cta="Open booking operations"
          />
        </div>
      ),
    },
    {
      id: "complaints",
      label: "Complaints",
      icon: FiAlertCircle,
      description: "Complaints inside your managed cities. Requires manage_complaints.",
      render: () => (
        <CtaCard
          to="/admin/complaints"
          title="Complaint operations"
          text="Review, assign, prioritize and resolve customer / worker complaints."
          cta="Open complaint operations"
        />
      ),
    },
    {
      id: "financial",
      label: "Financial",
      icon: FiPieChart,
      description: "Restricted to workers and bookings inside your managed cities.",
      render: () => (
        <Panel>
          <FinancialDashboardPanel />
        </Panel>
      ),
    },
    {
      id: "settlements",
      label: "Settlements",
      icon: FiCreditCard,
      description: "Settle outstanding cash commission and review history for your cities.",
      render: () => (
        <Panel>
          <SettlementPanel />
        </Panel>
      ),
    },
    {
      id: "worker-payouts",
      label: "Payouts",
      icon: FiSend,
      description: "Pay workers their net online earnings. Every step is audit-logged.",
      render: () => (
        <Panel>
          <WorkerPayoutsPanel />
        </Panel>
      ),
    },
    {
      id: "services",
      label: "Services",
      icon: FiLayers,
      description: "Platform-wide catalog. Requires manage_categories / manage_services.",
      render: () => (
        <Panel>
          <AdminServiceManagement />
        </Panel>
      ),
    },
  ];

  return <AdminPanelLayout sections={sections} />;
}

export default AdminDashboard;
