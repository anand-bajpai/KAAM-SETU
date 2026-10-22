import { useContext } from "react";
import { LanguageContext } from "./LanguageContext.js";
import { DEFAULT_LANG, defaultT, localeFor } from "./i18n.js";

/**
 * Current language and translator. Outside a provider it falls back to English,
 * so components still render in tests or in isolation.
 */
export function useI18n() {
  const ctx = useContext(LanguageContext);
  if (ctx) return ctx;
  return { lang: DEFAULT_LANG, setLang: () => {}, t: defaultT, locale: localeFor(DEFAULT_LANG) };
}
