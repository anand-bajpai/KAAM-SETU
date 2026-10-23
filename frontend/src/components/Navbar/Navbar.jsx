import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, NavLink, useLocation } from "react-router-dom";
import { FiMenu, FiX, FiGlobe, FiChevronDown, FiMapPin, FiPlusSquare } from "react-icons/fi";
import Container from "../common/Container";
import Button from "../common/Button";
import { LANGUAGES } from "../../constants";
import { cn } from "../../utils/cn";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import NotificationBell from "../notifications/NotificationBell";
import ProfileMenu from "./ProfileMenu";
import { isPanelPath } from "../../utils/panelRoutes";
import { getNavLinks, isAuthPagePath, MORE_LINKS, getInitials } from "./navConfig";
import WorkerMobileMenu from "./WorkerMobileMenu";

function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [language, setLanguage] = useState(LANGUAGES[0].code);
  const { user, isAuthenticated, logout } = useAuth();
  const { pathname } = useLocation();
  // Admin / super-admin panel: compact bar, no landing-page links.
  const isPanel = isPanelPath(pathname) && isAuthenticated;
  // Login / Join / forgot-password pages: only logo + Login + Join Now.
  const isAuthPage = !isAuthenticated && isAuthPagePath(pathname);
  // Links depend on who is logged in (customer / worker / admin) — see navConfig.
  const navLinks = isAuthPage ? [] : getNavLinks({ role: user?.role, isAuthenticated });
  // Workers on a phone: city under the logo, bell + avatar in the header
  // (no hamburger). Their menu is WorkerMobileMenu.
  const isWorker = isAuthenticated && user?.role === "worker" && !isPanel && !isAuthPage;
  const workerPhoto = user?.profileImage || user?.workerProfile?.profileImage;

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 12);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = isMenuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMenuOpen]);

  return (
    <header
      className={cn(
        // PHASE 14F — no longer `fixed`: the sticky positioning now
        // lives on the wrapper in MainLayout (which also stacks
        // EmailVerificationBanner directly beneath this header
        // without any overlap). See that file's comment for why.
        "relative transition-all duration-300",
        isPanel
          ? "border-b border-slate-200 bg-white py-2"
          : isScrolled
            ? "bg-white/90 backdrop-blur-md shadow-soft py-2"
            : "bg-white py-4"
      )}
    >
      <Container className={cn("flex items-center justify-between", isPanel && "max-w-[1600px]")}>
        {/* Logo */}
        {(() => {
          const logoInner = (
            <>
              <img
                src="/logo-icon.svg"
                alt=""
                width={41}
                height={48}
                className="h-11 w-auto shrink-0 sm:h-12"
              />
              <span className="flex flex-col leading-none">
                {/* Phones: the worker app is titled "Partner" beside the logo. */}
                {isWorker && (
                  <span className="font-display text-[1.45rem] font-extrabold text-navy-800 sm:hidden">Partner</span>
                )}
                <span className={cn("text-[1.65rem] sm:text-[1.85rem]", isWorker && "hidden sm:block")}>
                  <span className="text-navy-800">Kaam</span>
                  <span className="text-orange-500">Setu</span>
                </span>
                <span className="mt-1.5 hidden items-center gap-1.5 text-[10px] font-medium text-navy-600 sm:flex">
                  <span className="h-px w-3 bg-navy-300" aria-hidden="true" />
                  हर काम के लिए, सही इंसान से जुड़ें
                  <span className="h-px w-3 bg-navy-300" aria-hidden="true" />
                </span>
                {/* Phones: location sits under the brand block, not beside it. */}
                {isWorker && (
                  <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-navy-600 sm:hidden">
                    <FiMapPin className="shrink-0" aria-hidden="true" />
                    <span className="truncate">{user?.workerProfile?.city || "Location not set"}</span>
                  </span>
                )}
              </span>
            </>
          );
          const logoClass = "flex shrink-0 items-center gap-2 font-display font-extrabold text-navy-800";
          return isPanel ? (
            <Link to={ROLE_DASHBOARD_PATH[user?.role] || "/"} className={logoClass}>
              {logoInner}
            </Link>
          ) : (
            <Link
              to="/"
              className={logoClass}
              onClick={() => pathname === "/" && window.scrollTo({ top: 0, behavior: "smooth" })}
            >
              {logoInner}
            </Link>
          );
        })()}

        {/* Desktop Nav — landing-page anchors only make sense on the public site */}
        {!isPanel && navLinks.length > 0 && (
          <nav className="hidden lg:flex flex-1 items-center justify-center gap-1 xl:gap-3 px-4" aria-label="Primary">
            {navLinks.map((link) =>
              link.children ? (
                <div key={link.label} className="group relative">
                  <NavLink
                    to={link.href}
                    className="flex items-center gap-1 whitespace-nowrap px-2 py-2 text-sm font-medium text-navy-800 hover:text-orange-500 xl:px-3"
                  >
                    {link.label}
                    <FiChevronDown className="transition-transform group-hover:rotate-180" aria-hidden="true" />
                  </NavLink>
                  <div className="invisible absolute left-0 top-full z-50 w-52 rounded-xl border border-navy-100 bg-white p-2 opacity-0 shadow-card transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                    {link.children.map((c) => (
                      <Link key={c.label} to={c.href} className="block rounded-lg px-3 py-2 text-sm text-navy-700 hover:bg-orange-50 hover:text-orange-600">
                        {c.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : link.href.startsWith("/#") ? (
                <a key={link.label} href={link.href} className="whitespace-nowrap px-2 py-2 text-sm font-medium text-navy-800 hover:text-orange-500 xl:px-3">
                  {link.label}
                </a>
              ) : link.href.includes("#") ? (
                <Link
                  key={link.label}
                  to={link.href}
                  className="whitespace-nowrap px-2 py-2 text-sm font-medium text-navy-800 hover:text-orange-500 xl:px-3"
                >
                  {link.label}
                </Link>
              ) : (
                <NavLink
                  key={link.label}
                  to={link.href}
                  end={link.end}
                  className={({ isActive }) =>
                    cn(
                      "whitespace-nowrap border-b-2 px-2 py-2 text-sm font-medium xl:px-3",
                      isActive ? "border-orange-500 text-orange-500" : "border-transparent text-navy-800 hover:text-orange-500"
                    )
                  }
                >
                  {link.label}
                </NavLink>
              )
            )}
          </nav>
        )}

        {/* Desktop Right Actions */}
        <div className="hidden lg:flex shrink-0 items-center gap-1.5 xl:gap-2 whitespace-nowrap">
          {isPanel ? (
            <Link to="/" className="btn-ghost text-sm">
              View site
            </Link>
          ) : isAuthPage ? null : (
            <>
              <button
                type="button"
                aria-label="Switch language"
                onClick={() => setLanguage((prev) => (prev === "en" ? "hi" : "en"))}
                className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-navy-700 hover:bg-navy-50 transition-colors"
              >
                <FiGlobe />
                {language === "en" ? "हिंदी" : "English"}
              </button>

            </>
          )}

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              <ProfileMenu variant="light" />
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="mx-1 rounded-lg border border-orange-500 px-6 py-2.5 text-sm font-medium text-orange-500 transition-colors hover:bg-orange-50"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-600"
              >
                Join Now
              </Link>
            </>
          )}
        </div>

        {/* Mobile Toggle (panel mode keeps the bell one tap away) */}
        <div className="flex items-center gap-1 lg:hidden">
          {isPanel && <NotificationBell />}
          {isWorker && (
            <>
              {/* Phone only: opens the "My work" composer, the worker's way to post finished work. */}
              <Link
                to="/worker/dashboard#work"
                aria-label="Post your work"
                title="Post your work"
                className="flex h-10 w-10 items-center justify-center rounded-full text-navy-800"
              >
                <FiPlusSquare className="h-6 w-6" aria-hidden="true" />
              </Link>
              <NotificationBell />
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-label={isMenuOpen ? "Close account menu" : "Open account menu"}
                aria-expanded={isMenuOpen}
                className="ml-1 flex h-10 w-10 items-center justify-center rounded-full p-0.5"
              >
                <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-orange-500 text-sm font-semibold text-white">
                  {workerPhoto ? (
                    <img src={workerPhoto} alt="" className="h-full w-full object-cover" />
                  ) : (
                    getInitials(user?.name)
                  )}
                </span>
              </button>
            </>
          )}
          {isAuthPage && (
            <>
              <Link to="/login" className="rounded-lg border border-orange-500 px-3 py-1.5 text-sm font-medium text-orange-500">
                Login
              </Link>
              <Link to="/register" className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white">
                Join Now
              </Link>
            </>
          )}
          {!isAuthPage && !isWorker && <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full text-navy-800"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? <FiX className="text-2xl" /> : <FiMenu className="text-2xl" />}
          </button>}
        </div>
      </Container>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMenuOpen && (isWorker ? (
          <WorkerMobileMenu
            user={user}
            onNavigate={() => setIsMenuOpen(false)}
            onLogout={() => {
              setIsMenuOpen(false);
              logout();
            }}
          />
        ) : (
          <motion.nav
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="lg:hidden overflow-hidden bg-white border-t border-navy-100"
            aria-label="Mobile"
          >
            <Container className="flex flex-col gap-1 py-4">
              {!isPanel && (
                <>
                  {navLinks.map((link) =>
                    link.href.startsWith("/#") ? (
                      <a
                        key={link.label}
                        href={link.href}
                        onClick={() => setIsMenuOpen(false)}
                        className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        key={link.label}
                        to={link.href}
                        onClick={() => setIsMenuOpen(false)}
                        className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                      >
                        {link.label}
                      </Link>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setLanguage((p) => (p === "en" ? "hi" : "en"))}
                    className="flex items-center gap-2 rounded-lg px-4 py-3 text-left font-medium text-navy-700 hover:bg-navy-50"
                  >
                    <FiGlobe /> {language === "en" ? "हिंदी" : "English"}
                  </button>
                </>
              )}

              {isAuthenticated ? (
                <>
                  <div className="mt-1 flex items-center justify-between px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-800">{user.name}</p>
                      <p className="truncate text-xs text-navy-500">{user.email}</p>
                    </div>
                    <NotificationBell />
                  </div>
                  <Link
                    to="/account/profile"
                    onClick={() => setIsMenuOpen(false)}
                    className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                  >
                    Profile
                  </Link>
                  <Link
                    to={ROLE_DASHBOARD_PATH[user.role] || "/"}
                    onClick={() => setIsMenuOpen(false)}
                    className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                  >
                    Dashboard
                  </Link>
                  <Link
                    to="/account/settings"
                    onClick={() => setIsMenuOpen(false)}
                    className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                  >
                    Settings
                  </Link>
                  <Link
                    to="/account/change-password"
                    onClick={() => setIsMenuOpen(false)}
                    className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                  >
                    Change Password
                  </Link>
                  {MORE_LINKS.map((link) =>
                    link.href.startsWith("/#") ? (
                      <a
                        key={link.label}
                        href={link.href}
                        onClick={() => setIsMenuOpen(false)}
                        className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        key={link.label}
                        to={link.href}
                        onClick={() => setIsMenuOpen(false)}
                        className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                      >
                        {link.label}
                      </Link>
                    )
                  )}
                  <Button
                    onClick={() => {
                      setIsMenuOpen(false);
                      logout();
                    }}
                    variant="primary"
                    className="mt-2 w-full"
                  >
                    Log out
                  </Button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setIsMenuOpen(false)}
                    className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                  >
                    Login
                  </Link>
                  <Button href="/register" variant="primary" className="mt-2 w-full !rounded-lg">
                    Join Now
                  </Button>
                </>
              )}
            </Container>
          </motion.nav>
        ))}
      </AnimatePresence>
    </header>
  );
}

export default Navbar;
