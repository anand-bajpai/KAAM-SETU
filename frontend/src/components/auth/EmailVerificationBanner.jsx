import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FiX } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";

/**
 * PHASE 10B — non-blocking "please verify your email" nudge.
 *
 * Deliberately NOT a hard gate: auth.controller.js#login intentionally
 * does not block unverified users from logging in (see that file's
 * PHASE 10B comment for why), so this banner is the UX-level
 * counterpart — visible, dismissible-by-navigating-away, but never
 * something that locks the rest of the app behind it.
 *
 * PHASE 14F:
 * - Rendered directly under the (now sticky, space-occupying) Navbar
 *   in MainLayout — no longer overlaps it. See that file's comment.
 * - Added an explicit dismiss (×) button. This is a per-session UI
 *   dismissal only (component state — resets on next login/page
 *   load), NOT a change to verification state itself; the banner
 *   will reappear next session for as long as the account stays
 *   unverified, same as the existing "dismissible by navigating
 *   away" behavior already described above.
 * - Only ever shown for an authenticated, unverified user — never
 *   shown at all once `user.isVerified` is true, and disappears
 *   immediately after verification because AuthContext's `user` is
 *   refreshed at that point (see VerifyEmail.jsx).
 */
function EmailVerificationBanner() {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);

  if (!isAuthenticated || !user || user.isVerified || dismissed) {
    return null;
  }

  return (
    <div className="relative border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-800">
      <span className="pr-6 sm:pr-0">
        Please verify your email address.{" "}
        <Link
          to="/verify-email"
          state={{ email: user.email, from: location.pathname }}
          className="font-medium underline"
        >
          Verify now
        </Link>
      </span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss verification reminder"
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-amber-700 transition hover:bg-amber-100"
      >
        <FiX className="text-base" />
      </button>
    </div>
  );
}

export default EmailVerificationBanner;
