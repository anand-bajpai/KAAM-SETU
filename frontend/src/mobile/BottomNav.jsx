import { NavLink } from "react-router-dom";
import { FiHome, FiClipboard, FiCreditCard } from "react-icons/fi";

const TABS = [
  { to: "/app", label: "Home", icon: FiHome, end: true },
  { to: "/app/bookings", label: "Bookings", icon: FiClipboard },
  { to: "/app/wallet", label: "Wallet", icon: FiCreditCard },
];

/** Fixed bottom tab bar. Centred to the phone-width column on larger screens. */
function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] border-t border-navy-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="grid grid-cols-3">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition ${
                  isActive ? "text-orange-600" : "text-slate-500 hover:text-navy-800"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-8 w-14 items-center justify-center rounded-full transition ${
                      isActive ? "bg-orange-50" : ""
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  {label}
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
