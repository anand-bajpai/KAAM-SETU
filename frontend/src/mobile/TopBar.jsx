import { useNavigate } from "react-router-dom";
import { FiArrowLeft } from "react-icons/fi";
import LanguageToggle from "./i18n/LanguageToggle";
import { useI18n } from "./i18n/useI18n";

/**
 * Simple page header for inner mobile screens: back button, title, and the
 * language switch on the right. `onBack` overrides the default back behaviour
 * (used by multi-step flows).
 */
function TopBar({ title, right = <LanguageToggle />, fallback = "/app", onBack }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const goBack = () => {
    if (onBack) onBack();
    else if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur">
      <button
        type="button"
        onClick={goBack}
        aria-label={t("common.back")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy-800"
      >
        <FiArrowLeft className="h-5 w-5" />
      </button>
      <h1 className="flex-1 truncate font-display text-lg font-bold text-navy-800">{title}</h1>
      {right}
    </header>
  );
}

export default TopBar;
