import { useI18n } from "./useI18n";

const OPTIONS = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
];

/**
 * Language picker used in Settings. Both names are always visible, so the
 * customer can read the other language's name even while the app is in the
 * current one.
 */
function LanguageSwitch({ className = "" }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t("profile.language")} className={`grid grid-cols-2 gap-2 ${className}`}>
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
            className={`min-h-[3rem] rounded-2xl border px-4 py-3 font-display text-sm font-semibold transition active:scale-[0.99] ${
              active ? "border-orange-500 bg-orange-50 text-navy-800 ring-2 ring-orange-200" : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default LanguageSwitch;
