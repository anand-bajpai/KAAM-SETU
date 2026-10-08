import { useAuth } from "../context/AuthContext";

/**
 * Worker-recruitment content ("For Workers", "Join as a Worker", "Become a
 * Partner"...) is only for visitors. Once anyone is logged in — customer,
 * worker or admin — it is hidden.
 */
export function useShowWorkerPromos() {
  const { isAuthenticated } = useAuth();
  return !isAuthenticated;
}
