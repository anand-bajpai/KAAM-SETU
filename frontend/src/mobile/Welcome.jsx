import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiPhone, FiMail, FiArrowRight } from "react-icons/fi";
import { useAuth } from "../context/AuthContext";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import { CUSTOMER_HOME, homeForRole } from "./mobileRoutes";
import { useI18n } from "./i18n/useI18n";
import LanguageToggle from "./i18n/LanguageToggle";

/**
 * Step 2: log in, create an account, sign in with Google, or skip.
 * Skipping lets the person browse. Booking always asks them to log in.
 */
function Welcome() {
  const { googleLogin } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [error, setError] = useState("");

  const handleGoogle = async (credential) => {
    setError("");
    try {
      const me = await googleLogin(credential);
      navigate(homeForRole(me.role), { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || t("common.googleFailed"));
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white">
      {/* Hero */}
      <div className="relative flex flex-1 flex-col overflow-hidden bg-gradient-to-b from-navy-800 via-navy-700 to-navy-600 px-6 pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))] text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-xl font-extrabold">
            <img src="/logo-icon.svg" alt="" width={28} height={32} className="h-8 w-auto" />
            <span>
              Kaam<span className="text-orange-400">Setu</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <button
              type="button"
              onClick={() => navigate(CUSTOMER_HOME, { replace: true })}
              className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white backdrop-blur transition hover:bg-white/25"
            >
              {t("welcome.skip")}
            </button>
          </div>
        </div>

        <h1 className="mt-8 font-display text-3xl font-extrabold leading-tight text-white">{t("welcome.heroTitle")}</h1>
        <p className="mt-2 max-w-xs text-sm text-navy-100">{t("welcome.heroSub")}</p>

        <img
          src="/hero-worker.png"
          alt=""
          className="pointer-events-none absolute -bottom-2 right-0 h-64 w-auto object-contain object-bottom opacity-95"
        />
      </div>

      {/* Actions */}
      <div className="relative z-10 -mt-6 rounded-t-3xl bg-white px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-7 shadow-card">
        <h2 className="font-display text-lg font-bold text-navy-800">{t("welcome.startTitle")}</h2>
        <p className="mb-5 text-sm text-slate-500">{t("welcome.startSub")}</p>

        <div className="space-y-3">
          <Link
            to="/login"
            className="flex w-full items-center justify-between rounded-2xl bg-orange-500 px-5 py-4 font-display font-semibold text-white shadow-glow transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <FiPhone className="h-5 w-5" aria-hidden="true" />
              {t("welcome.phone")}
            </span>
            <FiArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>

          <div className="[&>div]:mx-auto">
            <GoogleSignInButton onCredential={handleGoogle} text="continue_with" />
          </div>

          <Link
            to="/register"
            className="flex w-full items-center justify-center gap-3 rounded-2xl border border-navy-200 px-5 py-3.5 font-display font-semibold text-navy-800 transition hover:bg-navy-50"
          >
            <FiMail className="h-5 w-5" aria-hidden="true" />
            {t("welcome.createAccount")}
          </Link>
        </div>

        {error && <p className="mt-3 text-center text-sm text-red-600">{error}</p>}

        <p className="mt-5 text-center text-xs text-slate-500">
          {t("welcome.partnerAsk")}{" "}
          <Link to="/register-worker" className="font-semibold text-navy-800 underline">
            {t("welcome.partnerLink")}
          </Link>
        </p>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-400">
          {t("welcome.termsPrefix")}{" "}
          <Link to="/terms" className="underline">
            {t("common.terms")}
          </Link>{" "}
          {t("welcome.termsAnd")}{" "}
          <Link to="/privacy" className="underline">
            {t("common.privacy")}
          </Link>
          {t("welcome.termsSuffix")}
        </p>
      </div>
    </div>
  );
}

export default Welcome;
