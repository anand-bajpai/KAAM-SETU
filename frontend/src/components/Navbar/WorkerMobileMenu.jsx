import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { FiLogOut } from "react-icons/fi";
import Container from "../common/Container";
import { WORKER_MOBILE_MENU, getInitials } from "./navConfig";

const STATUS_LABEL = {
  pending: "Pending review",
  under_review: "Under review",
  approved: "Verified",
  rejected: "Rejected",
  suspended: "Suspended",
};

/**
 * Phone menu for workers. Opened from the avatar in the header (replaces
 * the hamburger). Same slide-down panel as the rest of the site, but only
 * the worker's own account links.
 */
function WorkerMobileMenu({ user, onNavigate, onLogout }) {
  const photo = user?.profileImage || user?.workerProfile?.profileImage;
  const status = user?.workerProfile?.verificationStatus || "pending";

  return (
    <motion.nav
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.25 }}
      className="lg:hidden overflow-hidden border-t border-navy-100 bg-white"
      aria-label="Account menu"
    >
      <Container className="flex flex-col py-3">
        <div className="flex items-center gap-3 px-3 pb-3 pt-1">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-500 text-base font-semibold text-white">
            {photo ? (
              <img src={photo} alt="" className="h-full w-full object-cover" />
            ) : (
              getInitials(user?.name)
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy-800">{user?.name}</p>
            <p className="truncate text-xs text-navy-500">{user?.email}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-orange-600">
              {STATUS_LABEL[status] || status}
            </p>
          </div>
        </div>

        <ul className="border-t border-slate-100 pt-1">
          {WORKER_MOBILE_MENU.map(({ label, href, icon: Icon }) => (
            <li key={label}>
              <Link
                to={href}
                onClick={onNavigate}
                className="flex items-center gap-3 rounded-lg px-3 py-3 font-medium text-navy-700 hover:bg-navy-50"
              >
                <Icon className="text-lg text-slate-400" aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onLogout}
          className="mt-1 flex w-full items-center gap-3 rounded-lg border-t border-slate-100 px-3 py-3 text-left font-medium text-red-600 hover:bg-red-50"
        >
          <FiLogOut className="text-lg" aria-hidden="true" />
          Logout
        </button>
      </Container>
    </motion.nav>
  );
}

export default WorkerMobileMenu;
