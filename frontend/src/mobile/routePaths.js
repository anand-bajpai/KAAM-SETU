/**
 * Pure route rules for the phone app. No React or context imports, so these
 * can be unit-tested directly.
 */

/**
 * Paths that use the mobile app flow when the viewport is mobile-sized.
 * MainLayout uses this to hide the desktop navbar and footer for these pages.
 */
const MOBILE_FLOW_EXACT = [
  "/",
  "/language",
  "/role",
  "/welcome",
  "/login",
  "/register",
  "/otp",
  "/google-callback",
  "/location-setup",
  "/staff-login",
  "/password-login",
];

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

/**
 * Where to send someone after they sign in on the phone app. A page they were
 * trying to reach is used only if it is part of the mobile app and is not an
 * entry screen (welcome, login, and so on). Otherwise the role's home is used.
 * This stops a stored desktop path such as /user/dashboard from pulling a
 * customer back to the old web view.
 */
export function returnPathAfterLogin(from, roleHome) {
  const path = from?.pathname;
  if (typeof path !== "string" || /[?#\\]/.test(path) || path.split("/").includes("..")) return roleHome;
  if (roleHome === CUSTOMER_HOME && (path === "/app" || path.startsWith("/app/"))) return path;
  if ([CUSTOMER_HOME, "/worker/dashboard"].includes(roleHome) && /^\/bookings\/[a-f0-9]{24}$/i.test(path)) return path;
  return roleHome;
}
