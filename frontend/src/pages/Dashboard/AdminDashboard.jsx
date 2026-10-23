import {
  FiAlertCircle,
  FiCalendar,
  FiCamera,
  FiGrid,
  FiLayers,
  FiPieChart,
  FiUsers,
} from "react-icons/fi";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import OperationalDashboardPanel from "../../components/dashboard/OperationalDashboardPanel";
import WorkerManagementPanel from "../../components/dashboard/WorkerManagementPanel";
import BookingManagementPanel from "../../components/dashboard/BookingManagementPanel";
import FinanceHub from "../../components/dashboard/FinanceHub";
import AdminServiceManagement from "../../components/dashboard/AdminServiceManagement";
import { Panel } from "../../components/dashboard/ui";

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
      description: "Live numbers for your managed cities.",
      render: () => <OperationalDashboardPanel />,
    },
    {
      id: "bookings",
      label: "Bookings",
      icon: FiCalendar,
      description: "Filter by status or city. Open a booking to assign a worker or cancel.",
      render: () => (
        <Panel
          action={
            <Link to="/admin/bookings" className="text-xs font-semibold text-orange-600 hover:underline">
              Search all bookings →
            </Link>
          }
        >
          <BookingManagementPanel />
        </Panel>
      ),
    },
    {
      id: "workers",
      label: "Workers",
      icon: FiUsers,
      description: "Approve, review or suspend workers in your cities.",
      render: () => (
        <Panel>
          <WorkerManagementPanel />
        </Panel>
      ),
    },
    { id: "complaints", label: "Complaints", icon: FiAlertCircle, to: "/admin/complaints" },
    { id: "work-posts", label: "Work posts", icon: FiCamera, to: "/admin/work-posts" },
    {
      id: "financial",
      label: "Finance",
      icon: FiPieChart,
      description: "Revenue reports, cash settlements and worker payouts in one place.",
      render: () => (
        <Panel>
          <FinanceHub />
        </Panel>
      ),
    },
    {
      id: "services",
      label: "Services",
      icon: FiLayers,
      description: "Service catalog. Requires manage_categories / manage_services.",
      render: () => (
        <Panel>
          <AdminServiceManagement />
        </Panel>
      ),
    },
  ];

  const footerNote = (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-500 shadow-sm">
      <p className="mb-1.5 font-semibold text-navy-800">Your access</p>
      <Chips items={managedCities} empty="No cities assigned yet." />
      <div className="mt-2">
        <Chips items={permissions} empty="No permissions assigned yet." />
      </div>
    </div>
  );

  return <AdminPanelLayout sections={sections} footerNote={footerNote} />;
}

export default AdminDashboard;
