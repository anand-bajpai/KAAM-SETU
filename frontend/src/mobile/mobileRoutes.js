import { ROLE_DASHBOARD_PATH } from "../context/AuthContext";

/**
 * Paths that use the mobile app flow when the viewport is mobile-sized.
 * MainLayout uses this to hide the desktop navbar and footer for these pages.
 */
const MOBILE_FLOW_EXACT = ["/", "/language", "/welcome", "/login", "/register", "/otp"];

export function isMobileFlowPath(pathname = "") {
  return (
    MOBILE_FLOW_EXACT.includes(pathname) ||
    pathname === "/app" ||
    pathname.startsWith("/app/") ||
    pathname.startsWith("/bookings/")
  );
}

/** Where a logged-in customer lands on the mobile app. */
export const CUSTOMER_HOME = "/app";

/** Customers stay in the mobile app; staff go to their own dashboards. */
export function homeForRole(role) {
  if (!role || role === "user") return CUSTOMER_HOME;
  return ROLE_DASHBOARD_PATH[role] || CUSTOMER_HOME;
}
