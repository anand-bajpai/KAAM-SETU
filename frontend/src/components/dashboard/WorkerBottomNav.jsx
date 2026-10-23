import { Link, useLocation } from "react-router-dom";
import { FiGrid, FiDollarSign, FiZap } from "react-icons/fi";
import { cn } from "../../utils/cn";

/**
 * Phone-only tab bar for the worker dashboard: Overview, Quick job (centre,
 * raised, with a count of requests waiting for an answer), and Earnings.
 * Jobs opens from Overview, and the profile from the header menu. Hidden on
 * lg+ where the sidebar takes over.
 */
function activeTab(hash) {
  if (hash === "#quick") return "quick";
  if (hash === "#earnings") return "earnings";
  if (hash === "" || hash === "#overview") return "overview";
  return null; // #jobs or #profile: no tab is "current"
}

function SideTab({ active, to, label, icon: Icon }) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-[3.75rem] flex-col items-center justify-center gap-1 text-[11px] leading-none transition",
        active ? "font-semibold text-navy-800" : "font-medium text-slate-500 hover:text-navy-800"
      )}
    >
      <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}

function WorkerBottomNav({ quickCount = 0 }) {
  const { hash } = useLocation();
  const current = activeTab(hash);

  return (
    <nav
      aria-label="Worker navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-[430px] grid-cols-3 items-end">
        <li>
          <SideTab active={current === "overview"} to="/worker/dashboard" label="Overview" icon={FiGrid} />
        </li>
        <li className="flex justify-center">
          <Link
            to="/worker/dashboard#quick"
            aria-current={current === "quick" ? "page" : undefined}
            aria-label={quickCount > 0 ? `Quick job, ${quickCount} waiting` : "Quick job"}
            className="flex flex-col items-center pb-1.5 text-[11px] font-semibold leading-none text-navy-800"
          >
            <span
              className={cn(
                "relative -mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-orange-500 text-white shadow-glow ring-4 ring-white transition",
                current === "quick" && "ring-orange-100"
              )}
            >
              <FiZap className="h-6 w-6" aria-hidden="true" />
              {quickCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {quickCount}
                </span>
              )}
            </span>
            <span className="mt-1">Quick job</span>
          </Link>
        </li>
        <li>
          <SideTab active={current === "earnings"} to="/worker/dashboard#earnings" label="Earnings" icon={FiDollarSign} />
        </li>
      </ul>
    </nav>
  );
}

export default WorkerBottomNav;
