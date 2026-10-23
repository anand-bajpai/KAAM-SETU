import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import { useI18n } from "./i18n/useI18n";

const GOOGLE_CONFIGURED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

/**
 * "Sign in with Google" for the customer app. With VITE_GOOGLE_CLIENT_ID set
 * this is Google's own button. Without it, a visible button explains that
 * Google is not set up, so the option never silently disappears.
 */
function GoogleOption({ onCredential, onUnavailable, className = "" }) {
  const { t } = useI18n();

  if (GOOGLE_CONFIGURED) {
    return (
      <div className="[&>div]:mx-auto">
        <GoogleSignInButton onCredential={onCredential} text="signin_with" />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onUnavailable}
      className={`flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-white px-5 py-3.5 font-display font-semibold text-navy-800 transition hover:bg-slate-50 ${className}`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-[#4285F4]" aria-hidden="true">
        G
      </span>
      {t("google.signIn")}
    </button>
  );
}

export default GoogleOption;
