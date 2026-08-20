import { useAuth } from "../../context/AuthContext";
import NotificationBell from "../../components/notifications/NotificationBell";
import NotificationToaster from "../../components/notifications/NotificationToaster";
import ProfileMenu from "../../components/Navbar/ProfileMenu";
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
 */
function DashboardShell({ title, description, children }) {
  const { user } = useAuth();
  useHashScroll();

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
          <p className="text-sm text-slate-500">
            {description || (
              <>
                Signed in as {user?.name} ({ROLE_LABEL[user?.role] || user?.role})
              </>
            )}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <NotificationBell />
          <ProfileMenu />
        </div>
      </div>
      {children}
      <NotificationToaster />
    </div>
  );
}

export default DashboardShell;
