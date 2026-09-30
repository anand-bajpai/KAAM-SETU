import { useState } from "react";
import {
  FiAlertCircle,
  FiCalendar,
  FiCreditCard,
  FiGrid,
  FiLayers,
  FiPieChart,
  FiSend,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";
import * as authService from "../../services/authService";
import AdminPanelLayout from "../../layouts/AdminPanelLayout";
import OperationalDashboardPanel from "../../components/dashboard/OperationalDashboardPanel";
import WorkerManagementPanel from "../../components/dashboard/WorkerManagementPanel";
import BookingManagementPanel from "../../components/dashboard/BookingManagementPanel";
import SettlementPanel from "../../components/dashboard/SettlementPanel";
import WorkerPayoutsPanel from "../../components/dashboard/WorkerPayoutsPanel";
import FinancialDashboardPanel from "../../components/dashboard/FinancialDashboardPanel";
import AdminServiceManagement from "../../components/dashboard/AdminServiceManagement";
import PasswordInput from "../../components/common/PasswordInput";
import { CtaCard, Panel } from "../../components/dashboard/ui";

const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-navy-500";
const labelCls = "mb-1 block text-xs font-semibold text-slate-600";

const ALL_PERMISSIONS = [
  "manage_users",
  "manage_workers",
  "verify_workers",
  "manage_bookings",
  "manage_reviews",
  "manage_complaints",
  "manage_payments",
  "manage_services",
  "manage_categories",
  "manage_settlements",
  "view_financial_reports",
];

function SuperAdminDashboard() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    managedCitiesInput: "",
    permissions: [],
  });
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text }
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const togglePermission = (permission) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(permission)
        ? f.permissions.filter((p) => p !== permission)
        : [...f.permissions, permission],
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const managedCities = form.managedCitiesInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const { user } = await authService.createStaff({
        name: form.name,
        email: form.email,
        password: form.password,
        role: "admin",
        managedCities,
        permissions: form.permissions,
      });

      setMessage({ type: "success", text: `Admin account created: ${user.email}` });
      setForm({ name: "", email: "", password: "", managedCitiesInput: "", permissions: [] });
    } catch (err) {
      setMessage({ type: "error", text: err?.response?.data?.message || "Could not create admin." });
    } finally {
      setSubmitting(false);
    }
  };

  const createAdminForm = (
    <Panel title="New admin account" subtitle="Creates a city-scoped admin with only the permissions you pick." className="max-w-3xl">
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Full name</label>
          <input name="name" required value={form.name} onChange={handleChange} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Email</label>
          <input type="email" name="email" required value={form.email} onChange={handleChange} className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Temporary password</label>
          <PasswordInput name="password" required minLength={8} value={form.password} onChange={handleChange} />
        </div>

        <div>
          <label className={labelCls}>Managed cities (comma-separated)</label>
          <input
            name="managedCitiesInput"
            placeholder="Noida, Ghaziabad"
            value={form.managedCitiesInput}
            onChange={handleChange}
            className={inputCls}
          />
        </div>

        <div className="sm:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-600">Permissions</label>
            <div className="flex gap-3 text-xs font-medium">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, permissions: [...ALL_PERMISSIONS] }))}
                className="text-navy-600 hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, permissions: [] }))}
                className="text-slate-500 hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_PERMISSIONS.map((permission) => {
              const active = form.permissions.includes(permission);
              return (
                <button
                  type="button"
                  key={permission}
                  onClick={() => togglePermission(permission)}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition ${
                    active
                      ? "border-navy-800 bg-navy-800 text-white"
                      : "border-slate-300 text-slate-600 hover:border-navy-300"
                  }`}
                >
                  {permission.replace(/_/g, " ")}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-60"
          >
            {submitting ? "Creating…" : "Create admin"}
          </button>
          {message && (
            <p className={`text-sm ${message.type === "success" ? "text-emerald-600" : "text-red-600"}`}>{message.text}</p>
          )}
        </div>
      </form>
    </Panel>
  );

  const sections = [
    {
      id: "overview",
      label: "Overview",
      icon: FiGrid,
      description: "Platform-wide analytics across every city.",
      render: () => <OperationalDashboardPanel />,
    },
    {
      id: "bookings",
      label: "Bookings",
      icon: FiCalendar,
      description: "Every booking across every city, with live status and city filters.",
      render: () => (
        <div className="space-y-4">
          <Panel>
            <BookingManagementPanel />
          </Panel>
          <CtaCard
            to="/admin/bookings"
            title="Booking operations"
            text="Search, paginate and act on any booking — assign or reassign a worker, or cancel."
            cta="Open booking operations"
          />
        </div>
      ),
    },
    {
      id: "workers",
      label: "Workers",
      icon: FiUsers,
      description: "Every worker across every city, regardless of admin city scope.",
      render: () => (
        <Panel>
          <WorkerManagementPanel />
        </Panel>
      ),
    },
    {
      id: "complaints",
      label: "Complaints",
      icon: FiAlertCircle,
      description: "Every complaint across every city.",
      render: () => (
        <CtaCard
          to="/admin/complaints"
          title="Complaint operations"
          text="Review, assign, prioritize and resolve customer / worker complaints and disputes."
          cta="Open complaint operations"
        />
      ),
    },
    {
      id: "financial",
      label: "Financial",
      icon: FiPieChart,
      description: "Platform-wide financial reports across every city.",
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
      description: "Settle outstanding cash commission and review the full history.",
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
      description: "Platform-wide catalog — super admin always has full access.",
      render: () => (
        <Panel>
          <AdminServiceManagement />
        </Panel>
      ),
    },
    {
      id: "create-admin",
      label: "Admins",
      icon: FiUserPlus,
      description: "Create admin / staff accounts and scope them by city and permission.",
      render: () => createAdminForm,
    },
  ];

  return <AdminPanelLayout sections={sections} />;
}

export default SuperAdminDashboard;
