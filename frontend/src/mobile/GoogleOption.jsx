import { googleClientId, startGoogleSignIn } from "./googleRedirect";
import { useI18n } from "./i18n/useI18n";

const GOOGLE_CONFIGURED = Boolean(googleClientId());

/**
 * "Sign in with Google" for the phone app. It starts a full-page redirect (see
 * googleRedirect.js), so no popup is involved. Without VITE_GOOGLE_CLIENT_ID the
 * button still shows and says Google is not set up, so the option never vanishes.
 */
function GoogleOption({ from, onUnavailable, className = "" }) {
  const { t } = useI18n();

  const handleClick = () => {
    if (GOOGLE_CONFIGURED) startGoogleSignIn({ from });
    else onUnavailable?.();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-white px-5 py-3.5 font-display font-semibold text-navy-800 transition hover:bg-slate-50 active:scale-[0.99] ${className}`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-[#4285F4]" aria-hidden="true">
        G
      </span>
      {t("google.signIn")}
    </button>
  );
}

export default GoogleOption;
