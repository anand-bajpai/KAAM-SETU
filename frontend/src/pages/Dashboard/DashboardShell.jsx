import { useAuth } from "../../context/AuthContext";
import NotificationToaster from "../../components/notifications/NotificationToaster";
import { useHashScroll } from "../../hooks/useHashScroll";

const ROLE_LABEL = {
  user: "Customer",
  worker: "Worker",
  admin: "Admin",
  super_admin: "Super Admin",
};

/**
 * PHASE 14E — dashboard header redesign. Logout now lives inside the
 * profile menu (see ProfileMenu), so the old standalone logout button
 * is gone to avoid two logout controls on screen at once.
 *
 * PHASE 14F — the NotificationBell and ProfileMenu that used to be
 * rendered here are removed. Every dashboard route already renders
 * inside MainLayout, whose global Navbar renders both of those for
 * every authenticated user on every page — duplicating them here
 * put two bells and two profile menus on screen at once (see the
 * PHASE 14F report for the before/after). The global Navbar is now
 * the single source for both controls; this shell only owns the
 * page title/description.
 */
function DashboardShell({ title, description, children }) {
  const { user } = useAuth();
  useHashScroll();

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
        <p className="text-sm text-slate-500">
          {description || (
            <>
              Signed in as {user?.name} ({ROLE_LABEL[user?.role] || user?.role})
            </>
          )}
        </p>
      </div>
      {children}
      <NotificationToaster />
    </div>
  );
}

export default DashboardShell;
