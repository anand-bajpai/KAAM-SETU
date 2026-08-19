import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

/**
 * PHASE 10B — non-blocking "please verify your email" nudge.
 *
 * Deliberately NOT a hard gate: auth.controller.js#login intentionally
 * does not block unverified users from logging in (see that file's
 * PHASE 10B comment for why), so this banner is the UX-level
 * counterpart — visible, dismissible-by-navigating-away, but never
 * something that locks the rest of the app behind it.
 */
function EmailVerificationBanner() {
  const { user, isAuthenticated } = useAuth();

  if (!isAuthenticated || !user || user.isVerified) {
    return null;
  }

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-sm text-amber-800">
      Please verify your email address.{" "}
      <Link to="/verify-email" state={{ email: user.email }} className="font-medium underline">
        Verify now
      </Link>
    </div>
  );
}

export default EmailVerificationBanner;
