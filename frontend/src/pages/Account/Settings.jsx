import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as authService from "../../services/authService";
import { useAuth } from "../../context/AuthContext";
import { FiUser, FiLock, FiBell, FiChevronRight, FiLogOut } from "react-icons/fi";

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
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const handleSignOutEverywhere = async () => {
    if (!window.confirm("Sign out of every device, including this one?")) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      await authService.logoutAllDevices();
      logout();
      navigate("/login");
    } catch (err) {
      setSignOutError(err?.response?.data?.message || "Could not sign out of all devices. Please try again.");
      setSigningOut(false);
    }
  };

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
        <button
          type="button"
          onClick={handleSignOutEverywhere}
          disabled={signingOut}
          className="flex w-full items-center gap-4 rounded-lg border border-slate-200 p-4 text-left transition hover:bg-slate-50 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <FiLogOut />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-slate-900">
              {signingOut ? "Signing out…" : "Sign out of all devices"}
            </span>
            <span className="block text-sm text-slate-500">
              End every active session on all your devices, including this one.
            </span>
          </span>
        </button>
        {signOutError && (
          <p className="text-sm text-red-600" role="alert">
            {signOutError}
          </p>
        )}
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
