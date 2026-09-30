import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useLocation } from "react-router-dom";
import { FiMenu, FiX, FiSearch, FiGlobe } from "react-icons/fi";
import Container from "../common/Container";
import Button from "../common/Button";
import { APP_NAME, NAV_LINKS, LANGUAGES } from "../../constants";
import { cn } from "../../utils/cn";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import NotificationBell from "../notifications/NotificationBell";
import ProfileMenu from "./ProfileMenu";
import { isPanelPath } from "../../utils/panelRoutes";

function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [language, setLanguage] = useState(LANGUAGES[0].code);
  const { user, isAuthenticated, logout } = useAuth();
  // Admin / super-admin panel: compact bar, no landing-page links.
  const isPanel = isPanelPath(useLocation().pathname) && isAuthenticated;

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
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-800 text-orange-500">
                K
              </span>
              {APP_NAME}
            </>
          );
          const logoClass = "flex shrink-0 items-center gap-2 font-display font-extrabold text-xl text-navy-800";
          return isPanel ? (
            <Link to={ROLE_DASHBOARD_PATH[user?.role] || "/"} className={logoClass}>
              {logoInner}
            </Link>
          ) : (
            <a href="#top" className={logoClass}>
              {logoInner}
            </a>
          );
        })()}

        {/* Desktop Nav — landing-page anchors only make sense on the public site */}
        {!isPanel && (
          <nav className="hidden lg:flex flex-1 items-center justify-center gap-0.5 px-4" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="btn-ghost !px-3 text-sm whitespace-nowrap">
                {link.label}
              </a>
            ))}
          </nav>
        )}

        {/* Desktop Right Actions */}
        <div className="hidden lg:flex shrink-0 items-center gap-1.5 xl:gap-2 whitespace-nowrap">
          {isPanel ? (
            <Link to="/" className="btn-ghost text-sm">
              View site
            </Link>
          ) : (
            <>
              <button
                type="button"
                aria-label="Search"
                className="flex h-10 w-10 items-center justify-center rounded-full text-navy-700 hover:bg-navy-50 transition-colors"
              >
                <FiSearch className="text-lg" />
              </button>

              <button
                type="button"
                aria-label="Switch language"
                onClick={() => setLanguage((prev) => (prev === "en" ? "hi" : "en"))}
                className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-navy-700 hover:bg-navy-50 transition-colors"
              >
                <FiGlobe />
                {LANGUAGES.find((l) => l.code === language)?.label}
              </button>

              <a href="#become-partner" className="btn-ghost hidden !px-3 text-sm xl:inline-flex">
                Become a Worker
              </a>
            </>
          )}

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              <ProfileMenu variant="light" />
            </div>
          ) : (
            <>
              <Link to="/login" className="btn-ghost !px-3 text-sm">
                Login
              </Link>
              <Button href="/register" variant="primary" className="!py-2.5 !px-5 text-sm whitespace-nowrap">
                Register
              </Button>
            </>
          )}
        </div>

        {/* Mobile Toggle (panel mode keeps the bell one tap away) */}
        <div className="flex items-center gap-1 lg:hidden">
          {isPanel && <NotificationBell />}
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full text-navy-800"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? <FiX className="text-2xl" /> : <FiMenu className="text-2xl" />}
          </button>
        </div>
      </Container>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMenuOpen && (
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
                  {NAV_LINKS.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      onClick={() => setIsMenuOpen(false)}
                      className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50"
                    >
                      {link.label}
                    </a>
                  ))}
                  <div className="h-px bg-navy-100 my-2" />
                  <a href="#become-partner" className="rounded-lg px-4 py-3 text-navy-700 font-medium hover:bg-navy-50">
                    Become a Worker
                  </a>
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
                  <Button href="/register" variant="primary" className="mt-2 w-full">
                    Register
                  </Button>
                </>
              )}
            </Container>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

export default Navbar;
