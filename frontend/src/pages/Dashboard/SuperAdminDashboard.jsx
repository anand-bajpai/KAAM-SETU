import { useState } from "react";
import { Link } from "react-router-dom";
import * as authService from "../../services/authService";
import DashboardShell from "./DashboardShell";
import OperationalDashboardPanel from "../../components/dashboard/OperationalDashboardPanel";
import WorkerManagementPanel from "../../components/dashboard/WorkerManagementPanel";
import BookingManagementPanel from "../../components/dashboard/BookingManagementPanel";
import SettlementPanel from "../../components/dashboard/SettlementPanel";
import FinancialDashboardPanel from "../../components/dashboard/FinancialDashboardPanel";
import AdminServiceManagement from "../../components/dashboard/AdminServiceManagement";
import PasswordInput from "../../components/common/PasswordInput";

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

  return (
    <DashboardShell title="Super Admin dashboard">
      {/* PHASE 9D — global operational dashboard + analytics */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Operational overview</h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide — every city, regardless of admin city scope.
      </p>
      <OperationalDashboardPanel />

      <h2 className="mb-4 mt-12 text-lg font-semibold text-slate-900" id="create-admin">
        Create an admin account
      </h2>

      <form onSubmit={handleSubmit} className="max-w-lg space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Full name</label>
          <input
            name="name"
            required
            value={form.name}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
          <input
            type="email"
            name="email"
            required
            value={form.email}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Temporary password</label>
          <PasswordInput
            name="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange}
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Managed cities (comma-separated)
          </label>
          <input
            name="managedCitiesInput"
            placeholder="Noida, Ghaziabad"
            value={form.managedCitiesInput}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">Permissions</label>
          <div className="flex flex-wrap gap-2">
            {ALL_PERMISSIONS.map((permission) => {
              const active = form.permissions.includes(permission);
              return (
                <button
                  type="button"
                  key={permission}
                  onClick={() => togglePermission(permission)}
                  className={`rounded-full border px-3 py-1 text-sm transition ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 text-slate-600 hover:border-slate-400"
                  }`}
                >
                  {permission}
                </button>
              );
            })}
          </div>
        </div>

        {message && (
          <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-red-600"}`}>
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? "Creating…" : "Create admin"}
        </button>
      </form>

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="workers">
        Worker management
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Global access — every worker across every city, regardless of admin city scope.
      </p>

      <WorkerManagementPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900">Bookings</h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide — every booking across every city, with live status/city filters and summary stats.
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
          Search, paginate, and act on any booking platform-wide — find/assign/reassign a worker, or
          cancel a booking.
        </p>
      </div>


      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="settlements">
        Cash commission settlement
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide — every cash payment's commission across every city. Settle outstanding
        commission and review the full settlement history.
      </p>
      <SettlementPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="financial">
        Financial overview
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide financial reports across every city.
      </p>
      <FinancialDashboardPanel />

      <h2 className="mb-3 mt-12 text-lg font-semibold text-slate-900" id="services">
        Services &amp; categories
      </h2>
      <p className="mb-4 text-sm text-slate-500">
        Platform-wide catalog — super_admin always has full access regardless of permissions.
      </p>
      <AdminServiceManagement />

      {/* PHASE 9C — complaint + dispute management */}
      <div className="mb-4 mt-12">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Complaints & disputes</h2>
        <p className="mb-4 text-sm text-slate-500">
          Platform-wide — every complaint across every city, regardless of admin city scope.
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

export default SuperAdminDashboard;
