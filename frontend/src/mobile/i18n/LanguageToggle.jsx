import { useI18n } from "./useI18n";

const VARIANTS = {
  light: "border-navy-200 bg-white text-navy-800",
  dark: "border-white/30 bg-white/10 text-white",
};

/**
 * Top-bar switch between English and Hindi. The button shows the language it
 * switches to, written in that language. `variant="dark"` suits a coloured header.
 */
function LanguageToggle({ className = "", variant = "light" }) {
  const { lang, setLang, t } = useI18n();
  const next = lang === "hi" ? "en" : "hi";
  const nextName = t(`lang.name.${next}`);

  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      aria-label={t("lang.switchAria", { language: nextName })}
      lang={next}
      className={`inline-flex min-h-[2.25rem] shrink-0 items-center rounded-full border px-3 text-xs font-semibold shadow-soft transition active:scale-95 ${VARIANTS[variant] || VARIANTS.light} ${className}`}
    >
      {next === "hi" ? "हिन्दी" : "English"}
    </button>
  );
}

export default LanguageToggle;
