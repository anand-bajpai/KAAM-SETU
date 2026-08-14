import { useAuth } from "../../context/AuthContext";
import NotificationBell from "../../components/notifications/NotificationBell";
import NotificationToaster from "../../components/notifications/NotificationToaster";

function DashboardShell({ title, children }) {
  const { user, logout } = useAuth();

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500">
            Signed in as {user?.name} ({user?.role})
          </p>
        </div>
        <div className="flex items-center gap-3">
          <NotificationBell />
          <button
            onClick={logout}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Log out
          </button>
        </div>
      </div>
      {children}
      <NotificationToaster />
    </div>
  );
}

export default DashboardShell;
