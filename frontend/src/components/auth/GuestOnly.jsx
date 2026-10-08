import { Navigate } from "react-router-dom";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";

/** Sends already-logged-in users to their own dashboard instead of a signup page. */
function GuestOnly({ children }) {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return null;
  if (isAuthenticated) return <Navigate to={ROLE_DASHBOARD_PATH[user?.role] || "/"} replace />;
  return children;
}

export default GuestOnly;
