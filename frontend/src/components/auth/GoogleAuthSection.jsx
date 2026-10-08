import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth, ROLE_DASHBOARD_PATH } from "../../context/AuthContext";
import GoogleSignInButton from "./GoogleSignInButton";

/**
 * "Continue with Google" + an "or" divider, shared by Login and Register.
 * After success the person lands on their own role's dashboard (customer →
 * /user/dashboard, worker → /worker/dashboard), or back where they came from.
 */
function GoogleAuthSection({ text = "continue_with", position = "above" }) {
  const { googleLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) return null;

  const handleCredential = async (credential) => {
    setError("");
    setBusy(true);
    try {
      const me = await googleLogin(credential);
      const redirectTo = location.state?.from?.pathname || ROLE_DASHBOARD_PATH[me.role] || "/";
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || "Google sign-in failed. Please try again.");
      setBusy(false);
    }
  };

  const divider = (
    <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
      <span className="h-px flex-1 bg-slate-200" />
      or
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );

  return (
    <div className={position === "above" ? "mb-1" : "mt-1"}>
      {position === "below" && divider}
      <GoogleSignInButton onCredential={handleCredential} text={text} disabled={busy} />
      {error && <p className="mt-2 text-center text-sm text-red-600">{error}</p>}
      {position === "above" && divider}
    </div>
  );
}

export default GoogleAuthSection;
