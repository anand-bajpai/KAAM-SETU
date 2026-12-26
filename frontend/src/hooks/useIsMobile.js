import { useEffect, useState } from "react";

/**
 * Mobile breakpoint for the customer app flow. Anything narrower than the
 * Tailwind `md` breakpoint (768px) gets the app-style mobile UI.
 */
export const MOBILE_QUERY = "(max-width: 767px)";

function matches() {
  return typeof window !== "undefined" &&
    (window.Capacitor?.isNativePlatform?.() || window.matchMedia(MOBILE_QUERY).matches);
}

/** Reactive: flips when the viewport is resized across the breakpoint. */
export default function useIsMobile() {
  const [isMobile, setIsMobile] = useState(matches);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(matches());
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}
