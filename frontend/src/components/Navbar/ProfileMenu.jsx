import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  FiUser,
  FiGrid,
  FiCalendar,
  FiClock,
  FiBriefcase,
  FiDollarSign,
  FiCreditCard,
  FiStar,
  FiUsers,
  FiPieChart,
  FiTool,
  FiAlertCircle,
  FiBell,
  FiSettings,
  FiLock,
  FiLogOut,
  FiChevronDown,
} from "react-icons/fi";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import { MORE_LINKS } from "./navConfig";

const ROLE_LABEL = {
  user: "Customer",
  worker: "Worker",
  admin: "Admin",
  super_admin: "Super Admin",
};

/**
 * Menu items per role. `to` may include a `#section` hash — dashboard
 * pages render matching `id`s on their sections, and useHashScroll
 * (mounted in DashboardShell) smooth-scrolls to them. Only routes/
 * sections that actually exist are linked — nothing invented.
 */
function getMenuItems(role) {
  switch (role) {
    case "user":
      return [
        { label: "Profile", to: "/account/profile", icon: FiUser },
        { label: "My Dashboard", to: "/user/dashboard", icon: FiGrid },
        { label: "My Bookings", to: "/user/dashboard#bookings", icon: FiCalendar },
        { label: "My Complaints", to: "/complaints", icon: FiAlertCircle },
      ];
    case "worker":
      return [
        { label: "Profile", to: "/account/profile", icon: FiUser },
        { label: "Worker Dashboard", to: "/worker/dashboard", icon: FiGrid },
        { label: "My Jobs", to: "/worker/dashboard#jobs", icon: FiBriefcase },
        { label: "Earnings", to: "/worker/dashboard#earnings", icon: FiDollarSign },
        { label: "Reviews & Records", to: "/worker/dashboard#profile", icon: FiStar },
        { label: "My Complaints", to: "/complaints", icon: FiAlertCircle },
      ];
    case "admin":
      return [
        { label: "Admin Profile", to: "/account/profile", icon: FiUser },
        { label: "Admin Dashboard", to: "/admin/dashboard", icon: FiGrid },
        { label: "Bookings", to: "/admin/bookings", icon: FiCalendar },
        { label: "Workers", to: "/admin/dashboard#workers", icon: FiUsers },
        { label: "Complaints", to: "/admin/complaints", icon: FiAlertCircle },
        { label: "Financial Overview", to: "/admin/dashboard#financial", icon: FiPieChart },
        { label: "Services & Categories", to: "/admin/dashboard#services", icon: FiTool },
      ];
    case "super_admin":
      return [
        { label: "Super Admin Profile", to: "/account/profile", icon: FiUser },
        { label: "Super Admin Dashboard", to: "/super-admin/dashboard", icon: FiGrid },
        { label: "Admins/Staff", to: "/super-admin/dashboard#create-admin", icon: FiUsers },
        { label: "Workers", to: "/super-admin/dashboard#workers", icon: FiUsers },
        { label: "Bookings", to: "/admin/bookings", icon: FiCalendar },
        { label: "Complaints", to: "/admin/complaints", icon: FiAlertCircle },
        { label: "Financial Overview", to: "/super-admin/dashboard#financial", icon: FiPieChart },
        { label: "Services & Categories", to: "/super-admin/dashboard#services", icon: FiTool },
      ];
    default:
      return [];
  }
}

function initials(name) {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/**
 * PHASE 14E — role-aware authenticated user menu. One reusable
 * component for every role rather than per-role duplicates; the menu
 * item list is the only thing that varies (see getMenuItems above).
 *
 * Frontend-only visibility — the backend remains the sole source of
 * authorization truth for every link this menu renders.
 */
function ProfileMenu({ variant = "light" }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function handleEsc(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  if (!user) return null;

  const items = getMenuItems(user.role);
  const dashboardPath = ROLE_DASHBOARD_PATH[user.role] || "/";
  const isDark = variant === "dark";

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors ${
          isDark ? "hover:bg-white/10 text-white" : "hover:bg-navy-50 text-navy-800"
        }`}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-white">
          {initials(user.name)}
        </span>
        <FiChevronDown className={`text-sm transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        // PHASE 14F — same viewport-capped width fix as NotificationBell,
        // so this dropdown never clips off-screen on narrow phones.
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-white">
              {initials(user.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-orange-600">
                {ROLE_LABEL[user.role] || user.role}
              </p>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto py-1">
            {items.map(({ label, to, icon: Icon }) => (
              <Link
                key={label}
                to={to}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
              >
                <Icon className="text-slate-400" />
                {label}
              </Link>
            ))}
          </div>

          {/* General site pages: kept out of the navbar once logged in, one tap away here */}
          <div className="border-t border-slate-100 py-1">
            <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">More</p>
            {MORE_LINKS.map(({ label, href }) =>
              href.startsWith("/#") ? (
                <a
                  key={label}
                  href={href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  {label}
                </a>
              ) : (
                <Link
                  key={label}
                  to={href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
                >
                  {label}
                </Link>
              )
            )}
          </div>

          <div className="border-t border-slate-100 py-1">
            <Link
              to="/notifications"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <FiBell className="text-slate-400" />
              Notifications
            </Link>
            <Link
              to="/account/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <FiSettings className="text-slate-400" />
              Settings
            </Link>
            <Link
              to="/account/change-password"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <FiLock className="text-slate-400" />
              Change Password
            </Link>
          </div>

          <div className="border-t border-slate-100 py-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-red-600 transition hover:bg-red-50"
            >
              <FiLogOut />
              Logout
            </button>
          </div>

          {/* Fallback link in case a role ever has no menu items above */}
          {items.length === 0 && (
            <Link
              to={dashboardPath}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <FiGrid className="text-slate-400" />
              Dashboard
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export default ProfileMenu;
