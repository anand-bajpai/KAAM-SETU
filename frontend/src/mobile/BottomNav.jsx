import { NavLink } from "react-router-dom";
import { FiHome, FiGrid, FiClipboard, FiCreditCard, FiUser } from "react-icons/fi";
import { useI18n } from "./i18n/useI18n";

/**
 * Fixed bottom tab bar. The routes are the app's existing mobile routes; only
 * the set of tabs and their labels changed. Centred to the phone-width column on larger screens.
 */
function tabs(t) {
  return [
    { to: "/app", label: t("nav.home"), icon: FiHome, end: true },
    { to: "/app/services", label: t("nav.services"), icon: FiGrid },
    { to: "/app/bookings", label: t("nav.bookings"), icon: FiClipboard },
    { to: "/app/wallet", label: t("nav.payments"), icon: FiCreditCard },
    { to: "/app/profile", label: t("nav.profile"), icon: FiUser },
  ];
}

function BottomNav() {
  const { t } = useI18n();
  return (
    <nav
      aria-label={t("nav.aria")}
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-5">
        {tabs(t).map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="min-w-0">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex h-[3.75rem] flex-col items-center justify-center gap-1 text-[11px] leading-none transition ${
                  isActive ? "font-semibold text-navy-800" : "font-medium text-slate-500 hover:text-navy-800"
                }`
              }
            >
              {() => (
                <>
                  <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                  <span className="max-w-full truncate">{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default BottomNav;
