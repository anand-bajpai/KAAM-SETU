import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { homeForRole } from "./mobileRoutes";
import { useI18n } from "./i18n/useI18n";
import { hasChosenLanguage } from "./i18n/languageChoice";

/**
 * Step 1: full-screen logo. After a short pause it moves on:
 * a signed-in customer goes straight to the app, staff go to their dashboard,
 * a new device goes to the language choice, and everyone else goes to the role choice.
 */
function Splash() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();

  useEffect(() => {
    if (loading) return undefined;
    const timer = setTimeout(() => {
      if (user) {
        navigate(homeForRole(user.role), { replace: true });
        return;
      }
      // A new device picks its language first; then everyone chooses services or partner.
      navigate(hasChosenLanguage() ? "/role" : "/language", { replace: true });
    }, 1600);
    return () => clearTimeout(timer);
  }, [loading, user, navigate]);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-b from-navy-800 to-navy-900 px-6 text-center text-white">
      <img src="/logo-icon.svg" alt="" width={64} height={72} className="mb-4 h-16 w-auto" />
      <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">
        <span>Kaam</span>
        <span className="text-orange-400">Setu</span>
      </h1>
      <p className="mt-3 max-w-[18rem] text-sm text-navy-200">{t("splash.tagline")}</p>
      <div className="mt-10 flex gap-1.5" aria-label={t("common.loading")}>
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.3s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.15s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400" />
      </div>
    </div>
  );
}

export default Splash;
