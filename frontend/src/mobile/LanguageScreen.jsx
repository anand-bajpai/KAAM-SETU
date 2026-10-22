import { useNavigate } from "react-router-dom";
import { FiCheck, FiArrowRight } from "react-icons/fi";
import { useI18n } from "./i18n/useI18n";
import { markLanguageChosen } from "./i18n/languageChoice";

const OPTIONS = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
];

/**
 * First screen on a new device, shown after the splash. Picking a language
 * switches the text on this screen at once. Continue remembers the choice and
 * opens the welcome screen. Settings can change it later.
 */
function LanguageScreen() {
  const navigate = useNavigate();
  const { lang, setLang, t } = useI18n();

  const next = () => {
    markLanguageChosen();
    navigate("/welcome", { replace: true });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-gradient-to-b from-navy-800 to-navy-900 px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(3.5rem+env(safe-area-inset-top))] text-white">
      <img src="/logo-icon.svg" alt="" width={56} height={63} className="mx-auto mb-6 h-14 w-auto" />
      <h1 className="text-center font-display text-2xl font-extrabold text-white">{t("langScreen.title")}</h1>
      <p className="mt-2 text-center text-sm text-navy-200">{t("langScreen.sub")}</p>

      <div role="radiogroup" aria-label={t("langScreen.title")} className="mt-10 space-y-3">
        {OPTIONS.map((option) => {
          const active = lang === option.code;
          return (
            <button
              key={option.code}
              type="button"
              role="radio"
              aria-checked={active}
              lang={option.code}
              onClick={() => setLang(option.code)}
              className={`flex w-full items-center justify-between rounded-2xl border px-5 py-4 font-display text-lg font-semibold transition active:scale-[0.99] ${
                active ? "border-orange-400 bg-white text-navy-800" : "border-white/20 bg-white/5 text-white"
              }`}
            >
              {option.label}
              {active && (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-500 text-white">
                  <FiCheck aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={next}
        className="mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 py-4 font-display font-semibold text-white shadow-glow transition active:scale-[0.99]"
      >
        {t("common.continue")}
        <FiArrowRight aria-hidden="true" />
      </button>
    </div>
  );
}

export default LanguageScreen;
