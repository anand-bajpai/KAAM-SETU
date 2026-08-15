import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import * as authService from "../../services/authService";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";

/**
 * PHASE 10B — email verification via a 6-digit OTP.
 *
 * Reached either:
 *   - right after registration (Register.jsx / RegisterWorker.jsx can
 *     link here, prefilling the email via router state), or
 *   - from the "verify your email" banner shown to a logged-in but
 *     unverified user (see components/auth/EmailVerificationBanner.jsx).
 *
 * Does NOT log the user in or out — verification is independent of the
 * session. If the user is already authenticated, a successful verify
 * just refreshes their cached `user.isVerified` flag in context.
 */
function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();

  const [email, setEmail] = useState(location.state?.email || user?.email || "");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const data = await authService.verifyEmail({ email, otp });
      setMessage(data.message || "Email verified successfully.");

      // If this is the logged-in user verifying themselves, reflect it
      // immediately in context — no need to force a re-login.
      if (user && user.email === email.trim().toLowerCase()) {
        setUser({ ...user, isVerified: true });
      }
    } catch (err) {
      setError(err?.response?.data?.message || "Verification failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email) {
      setError("Enter your email first.");
      return;
    }
    setError("");
    setMessage("");
    setResending(true);
    try {
      const data = await authService.resendVerification({ email });
      // Backend intentionally returns a generic message either way
      // (spec: never reveal whether the account exists).
      setMessage(data.message || "If an account exists with this email, a verification code has been sent.");
    } catch (err) {
      setError(err?.response?.data?.message || "Could not resend the code. Please try again.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Verify your email</h1>
      <p className="mb-6 text-sm text-slate-600">
        Enter the 6-digit code we emailed you. It expires a few minutes after it's sent.
      </p>

      <form onSubmit={handleVerify} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Verification code</label>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            required
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="123456"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-[0.5em] outline-none focus:border-slate-500"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {message && <p className="text-sm text-emerald-600">{message}</p>}

        <button
          type="submit"
          disabled={submitting || otp.length !== 6}
          className="w-full rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? "Verifying…" : "Verify email"}
        </button>
      </form>

      <button
        type="button"
        onClick={handleResend}
        disabled={resending}
        className="mt-4 text-sm font-medium text-slate-900 underline disabled:opacity-60"
      >
        {resending ? "Sending…" : "Resend code"}
      </button>

      <p className="mt-6 text-sm text-slate-600">
        {user ? (
          <button
            type="button"
            onClick={() => navigate(ROLE_DASHBOARD_PATH[user.role] || "/", { replace: true })}
            className="font-medium text-slate-900 underline"
          >
            Continue to dashboard
          </button>
        ) : (
          <>
            Already verified?{" "}
            <Link to="/login" className="font-medium text-slate-900 underline">
              Log in
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}

export default VerifyEmail;
