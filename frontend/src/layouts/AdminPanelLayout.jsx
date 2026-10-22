import { useEffect } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import NotificationToaster from "../components/notifications/NotificationToaster";
import { cn } from "../utils/cn";

const ROLE_LABEL = { user: "Customer", worker: "Worker", admin: "Admin", super_admin: "Super Admin" };

function initials(name) {
  if (!name) return "?";
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

/**
 * Sidebar + content shell for the admin / super-admin dashboards.
 *
 * - One section visible at a time (driven by the URL hash, so the
 *   profile-menu links like `/super-admin/dashboard#workers` keep
 *   working and the back button / refresh restore the tab) instead of
 *   one endless scroll with every panel fetching at once.
 * - Desktop: sticky left sidebar. Mobile: sticky scrollable pill bar.
 *   Both sit exactly under the locked navbar via the `--header-h` CSS
 *   variable published by MainLayout.
 *
 * sections: [{ id, label, icon, description, render }]
 */
function AdminPanelLayout({ sections, footerNote, mobileTabs = true }) {
  const { user } = useAuth();
  const { hash } = useLocation();
  const navigate = useNavigate();

  const requested = hash.replace("#", "");
  const active = sections.find((s) => s.id === requested) || sections[0];

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [active.id]);

  const select = (section) =>
    section.to ? navigate(section.to) : navigate({ hash: `#${section.id}` });
  const headerOffset = "var(--header-h, 64px)";

  const NavButton = ({ section, pill }) => {
    const Icon = section.icon;
    const isActive = !section.to && section.id === active.id;
    return (
      <button
        type="button"
        onClick={() => select(section)}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "flex items-center gap-2.5 font-medium transition",
          pill
            ? "shrink-0 rounded-full px-3.5 py-2 text-sm"
            : "w-full rounded-xl px-3 py-2.5 text-left text-sm",
          isActive
            ? "bg-gradient-to-r from-orange-500 to-orange-400 text-white shadow-glow"
            : "text-slate-600 hover:bg-slate-100 hover:text-navy-800"
        )}
      >
        {Icon && <Icon className={cn("shrink-0 text-lg", isActive ? "text-white" : "text-slate-400")} />}
        <span className="whitespace-nowrap">{section.label}</span>
        {section.badge ? (
          <span className="ml-auto rounded-full bg-white/90 px-1.5 text-[10px] font-bold text-orange-600">{section.badge}</span>
        ) : null}
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-5 lg:px-6">
      {/* mobile / tablet: locked pill bar (workers use the bottom tab bar instead) */}
      {mobileTabs && (
      <nav
        aria-label="Dashboard sections"
        className="sticky z-30 -mx-3 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:-mx-5 sm:px-5 lg:hidden"
        style={{ top: headerOffset }}
      >
        <div className="flex gap-2 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sections.map((s) => (
            <NavButton key={s.id} section={s} pill />
          ))}
        </div>
      </nav>
      )}

      <div className="grid gap-6 py-4 sm:py-5 lg:grid-cols-[232px_minmax(0,1fr)] lg:py-6">
        {/* desktop: locked sidebar */}
        <aside className="hidden lg:block">
          <div
            className="sticky space-y-4 overflow-y-auto"
            style={{
              top: `calc(${headerOffset} + 1.5rem)`,
              maxHeight: `calc(100dvh - ${headerOffset} - 3rem)`,
            }}
          >
            <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-navy-800 to-navy-600 p-3 shadow-card">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-bold text-white">
                {initials(user?.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
                <p className="text-xs text-navy-200">{ROLE_LABEL[user?.role] || user?.role}</p>
              </div>
            </div>

            <nav aria-label="Dashboard sections" className="space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
              {sections.map((s) => (
                <NavButton key={s.id} section={s} />
              ))}
            </nav>

            {footerNote}
          </div>
        </aside>

        {/* content */}
        <div className="min-w-0">
          <div className="mb-4">
            <h1 className="font-display text-xl font-bold text-navy-800 sm:text-2xl">{active.label}</h1>
            {active.description && <p className="mt-0.5 text-sm text-slate-500">{active.description}</p>}
          </div>

          <motion.div key={active.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            {active.render()}
          </motion.div>
        </div>
      </div>

      <NotificationToaster />
    </div>
  );
}

export default AdminPanelLayout;
