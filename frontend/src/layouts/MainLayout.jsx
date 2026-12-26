import { Suspense, useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar";
import Footer from "../components/Footer/Footer";
import EmailVerificationBanner from "../components/auth/EmailVerificationBanner";
import { isPanelPath } from "../utils/panelRoutes";
import useIsMobile from "../hooks/useIsMobile";
import { isMobileFlowPath } from "../mobile/mobileRoutes";

/**
 * Navbar lock fix: the root wrapper used `overflow-x-hidden`, which
 * silently turns the wrapper into a scroll container and breaks
 * `position: sticky` on every child (the navbar scrolled away with the
 * page). `overflow-x-clip` clips horizontally WITHOUT creating a scroll
 * container, so the header now stays locked at the top.
 *
 * The header's live height (navbar + verification banner) is published
 * as the CSS variable `--header-h`, so sticky sidebars / tab bars can
 * sit exactly below it even when the banner appears or is dismissed.
 *
 * Admin/super-admin pages are "panel mode": no footer, so the panel
 * uses the full viewport height instead of wasting space.
 */
function MainLayout() {
  const { pathname } = useLocation();
  const isPanel = isPanelPath(pathname);
  const isMobile = useIsMobile();
  // Mobile app screens bring their own header and tab bar, so the desktop
  // navbar is skipped for them. The footer is hidden on every mobile screen.
  const hideChrome = isMobile && isMobileFlowPath(pathname);
  const headerRef = useRef(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return undefined;
    const publish = () =>
      document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hideChrome]);

  if (hideChrome) {
    return (
      <div className="min-h-screen overflow-x-clip bg-slate-100">
        <Suspense fallback={<p className="px-4 py-16 text-center text-sm text-slate-500">Loading…</p>}>
          <Outlet />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <div ref={headerRef} className="sticky top-0 z-50">
        <Navbar />
        {isMobile && <EmailVerificationBanner />}
      </div>
      <main className="flex-1">
        <Suspense
          fallback={<p className="px-4 py-16 text-center text-sm text-slate-500">Loading…</p>}
        >
          <Outlet />
        </Suspense>
      </main>
      {!isPanel && (
        <div className="hidden md:block">
          <Footer />
        </div>
      )}
    </div>
  );
}

export default MainLayout;
