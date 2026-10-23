import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import useIsMobile from "../../hooks/useIsMobile";

/**
 * On a phone, a signed-in customer opening a desktop account page is sent to
 * the matching phone screen instead. Workers and staff keep the page they use
 * (for example, a worker's Edit profile still opens here).
 */
function CustomerMobileRedirect({ to, children }) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  if (isMobile && user?.role === "user") return <Navigate to={to} replace />;
  return children;
}

export default CustomerMobileRedirect;
