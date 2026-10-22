import { Link, useLocation } from "react-router-dom";
import { FiGrid, FiDollarSign } from "react-icons/fi";
import { cn } from "../../utils/cn";

/**
 * Phone-only tab bar for the worker dashboard: Overview and Earnings.
 * Jobs is opened from the "New requests" card on Overview, and the profile
 * from the header menu. Hidden on lg+ where the sidebar takes over.
 */
const TABS = [
  { id: "overview", label: "Overview", to: "/worker/dashboard", icon: FiGrid },
  { id: "earnings", label: "Earnings", to: "/worker/dashboard#earnings", icon: FiDollarSign },
];

function activeTab(hash) {
  if (hash === "#earnings") return "earnings";
  if (hash === "" || hash === "#overview") return "overview";
  return null; // e.g. #jobs or #profile: neither tab is "current"
}

function WorkerBottomNav() {
  const { hash } = useLocation();
  const current = activeTab(hash);

  return (
    <nav
      aria-label="Worker navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-[430px] grid-cols-2">
        {TABS.map(({ id, label, to, icon: Icon }) => {
          const isActive = current === id;
          return (
            <li key={id} className="min-w-0">
              <Link
                to={to}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-[3.75rem] flex-col items-center justify-center gap-1 text-[11px] leading-none transition",
                  isActive ? "font-semibold text-navy-800" : "font-medium text-slate-500 hover:text-navy-800"
                )}
              >
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default WorkerBottomNav;
