import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiArrowLeft, FiChevronRight } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import PasswordInput from "../components/common/PasswordInput";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import { homeForRole } from "./mobileRoutes";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";

/**
 * Mobile login, two steps: (1) mobile number, (2) password.
 * Uses the existing POST /auth/login (phone + password). Phone OTP is not
 * on the backend yet, so this step can be swapped for OTP later without
 * changing the screens around it.
 */
const GOOGLE_ENABLED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

function MobileLogin() {
  const { login, googleLogin } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  // `from` is set by ProtectedRoute / booking gate: { pathname, state }
  const from = location.state?.from;

  const [step, setStep] = useState("phone"); // phone | password
  const [digits, setDigits] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const phoneValid = /^[6-9]\d{9}$/.test(digits);

  const goBack = () => {
    if (step === "password") {
      setStep("phone");
      setError("");
      return;
    }
    navigate("/welcome");
  };

  const afterLogin = (user) => {
    if (from?.pathname) {
      navigate(from.pathname, { replace: true, state: from.state });
      return;
    }
    navigate(homeForRole(user.role), { replace: true });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login({ identifier: digits, password });
      afterLogin(user);
    } catch (err) {
      setError(err?.response?.data?.message || t("login.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async (credential) => {
    setError("");
    try {
      const user = await googleLogin(credential);
      afterLogin(user);
    } catch (err) {
      setError(err?.response?.data?.message || t("common.googleFailed"));
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white px-5 pb-8 pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBack}
          aria-label={t("login.backAria")}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-navy-800"
        >
          <FiArrowLeft className="h-5 w-5" />
        </button>
        <LanguageToggle />
      </div>

      <div className="mt-6">
        <h1 className="font-display text-2xl font-extrabold text-navy-800">
          {step === "phone" ? t("login.phoneTitle") : t("login.passwordTitle")}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {step === "phone"
            ? t("login.phoneSub")
            : (
              <>
                +91 {digits}{" "}
                <button type="button" onClick={() => setStep("phone")} className="font-semibold text-navy-800 underline">
                  {t("login.change")}
                </button>
              </>
            )}
        </p>
      </div>

      {step === "phone" && (
        <form
          className="mt-8 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (phoneValid) setStep("password");
          }}
        >
          <div className="flex items-center gap-3 rounded-2xl border border-slate-300 px-4 py-3 focus-within:border-navy-600">
            <span className="font-display font-semibold text-slate-700">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder={t("login.phonePlaceholder")}
              value={digits}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="w-full bg-transparent text-lg font-semibold tracking-wide text-navy-800 outline-none placeholder:font-normal placeholder:text-slate-400"
              aria-label={t("login.phonePlaceholder")}
            />
          </div>

          <button
            type="submit"
            disabled={!phoneValid}
            className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
          >
            {t("common.continue")}
          </button>

          {GOOGLE_ENABLED && (
            <>
              <div className="my-2 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                {t("common.or")}
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <GoogleSignInButton onCredential={handleGoogle} text="continue_with" />
            </>
          )}
        </form>
      )}

      {step === "password" && (
        <form onSubmit={handleLogin} className="mt-8 space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">{t("login.passwordLabel")}</label>
            <PasswordInput
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-2xl"
              inputClassName="rounded-2xl border-slate-300 py-3.5 focus:border-navy-600"
            />
            <div className="mt-2 text-right">
              <Link to="/forgot-password" className="text-xs font-semibold text-navy-800 underline">
                {t("login.forgot")}
              </Link>
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={submitting || !password}
            className="w-full rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition disabled:bg-slate-300 disabled:shadow-none"
          >
            {submitting ? t("login.loggingIn") : t("login.submit")}
          </button>
        </form>
      )}

      {error && step === "phone" && <p className="mt-4 text-sm text-red-600">{error}</p>}

      <div className="mt-auto pt-10 text-center text-sm text-slate-600">
        {t("login.newHere")}{" "}
        <Link to="/register" state={{ from }} className="inline-flex items-center font-semibold text-navy-800">
          {t("login.createLink")} <FiChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

export default MobileLogin;
