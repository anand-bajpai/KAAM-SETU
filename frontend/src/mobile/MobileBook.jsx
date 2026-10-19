import { useNavigate, useLocation, Link } from "react-router-dom";
import { FiLock } from "react-icons/fi";
import MobileShell from "./MobileShell";
import TopBar from "./TopBar";
import BookingCreateForm from "../components/dashboard/BookingCreateForm";
import { useAuth } from "../context/AuthContext";

/**
 * Booking screen. Booking needs an account, so a guest who taps a service
 * sees a login gate here. Their chosen service and area are kept in the
 * route state and restored after login.
 */
function MobileBook() {
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (loading) return null;

  if (!isAuthenticated) {
    const from = { pathname: "/app/book", state: location.state };
    return (
      <MobileShell>
        <TopBar title="Service book karein" />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-orange-500">
            <FiLock className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-display text-xl font-bold text-navy-800">Booking ke liye login karein</h2>
          <p className="mt-2 text-sm text-slate-500">
            Login ya account banane ke baad aapki chuni hui service yahin khul jayegi.
          </p>
          <div className="mt-6 w-full space-y-3">
            <Link
              to="/login"
              state={{ from }}
              className="block w-full rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow"
            >
              Login karein
            </Link>
            <Link
              to="/register"
              state={{ from }}
              className="block w-full rounded-2xl border border-navy-200 py-3.5 font-display font-semibold text-navy-800"
            >
              Naya account banayein
            </Link>
          </div>
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell>
      <TopBar title="Service book karein" />
      <div className="flex-1 p-4">
        <div className="rounded-2xl bg-white p-4 shadow-soft [&_button[type=submit]]:w-full [&_button[type=submit]]:rounded-2xl [&_button[type=submit]]:bg-orange-500 [&_button[type=submit]]:py-3.5 [&_button[type=submit]]:font-display [&_button[type=submit]]:font-semibold [&_button[type=submit]]:text-white [&_button[type=submit]]:shadow-glow">
          <BookingCreateForm onCreated={() => navigate("/app/bookings")} />
        </div>
      </div>
    </MobileShell>
  );
}

export default MobileBook;
