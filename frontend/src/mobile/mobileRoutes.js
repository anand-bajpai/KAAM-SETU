import { ROLE_DASHBOARD_PATH } from "../context/AuthContext";
import { CUSTOMER_HOME, isMobileFlowPath, returnPathAfterLogin as returnPath } from "./routePaths";

export { CUSTOMER_HOME, isMobileFlowPath };

/** Customers stay in the mobile app; staff go to their own dashboards. */
export function homeForRole(role) {
  if (!role || role === "user") return CUSTOMER_HOME;
  return ROLE_DASHBOARD_PATH[role] || CUSTOMER_HOME;
}

/** Where to go after sign-in on the phone app. See routePaths.returnPathAfterLogin. */
export function returnPathAfterLogin(from, role) {
  return returnPath(from, homeForRole(role));
}
