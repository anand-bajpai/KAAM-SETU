import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { FiUser, FiLock, FiBell, FiChevronRight } from "react-icons/fi";

const ROLE_LABEL = {
  user: "Customer",
  worker: "Worker",
  admin: "Admin",
  super_admin: "Super Admin",
};

function SettingsRow({ icon: Icon, title, description, to, external }) {
  const content = (
    <div className="flex items-center gap-4 rounded-lg border border-slate-200 p-4 transition hover:bg-slate-50">
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
        <Icon />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900">{title}</p>
        <p className="text-sm text-slate-500">{description}</p>
      </div>
      <FiChevronRight className="flex-shrink-0 text-slate-400" />
    </div>
  );

  if (external) return content;
  return <Link to={to}>{content}</Link>;
}

/**
 * PHASE 14E — /account/settings. Links out to the existing, already-
 * implemented flows (Profile, Change Password) rather than duplicating
 * their logic or creating a second password-change API.
 */
function Settings() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="mb-1 text-2xl font-semibold text-slate-900">Settings</h1>
      <p className="mb-8 text-sm text-slate-500">
        Signed in as {user?.name} ({ROLE_LABEL[user?.role] || user?.role})
      </p>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Account</h2>
      <div className="mb-8 space-y-3">
        <SettingsRow
          icon={FiUser}
          title="Profile"
          description="View your name, contact details, and role information."
          to="/account/profile"
        />
      </div>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Security</h2>
      <div className="mb-8 space-y-3">
        <SettingsRow
          icon={FiLock}
          title="Change password"
          description="Update the password used to sign in to your account."
          to="/account/change-password"
        />
      </div>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Notifications</h2>
      <div className="space-y-3">
        <SettingsRow
          icon={FiBell}
          title="Notification bell"
          description="Realtime and unread notifications are available from the bell icon in the navigation bar."
          external
        />
      </div>
    </div>
  );
}

export default Settings;
