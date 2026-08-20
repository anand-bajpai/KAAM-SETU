import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * PHASE 14E — react-router's <BrowserRouter> does not auto-scroll to
 * an in-page hash (that's a data-router-only feature). Dashboard pages
 * are single long scrollable pages with named sections (#jobs,
 * #earnings, #bookings, ...), and the profile menu / dashboard nav
 * link to those sections via hash — so this hook does the scrolling.
 */
export function useHashScroll() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const id = hash.replace("#", "");
    // Wait a tick so the target section has actually rendered.
    const timer = setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => clearTimeout(timer);
  }, [hash]);
}
