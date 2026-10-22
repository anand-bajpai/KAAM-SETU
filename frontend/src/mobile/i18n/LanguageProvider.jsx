import { useCallback, useEffect, useMemo, useState } from "react";
import { LanguageContext } from "./LanguageContext.js";
import useIsMobile from "../../hooks/useIsMobile.js";
import { DEFAULT_LANG, LANGS, localeFor, translate } from "./i18n.js";

/** The chosen language is remembered on this device. */
const STORAGE_KEY = "kaamsetu.lang";

function readStored() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return LANGS.includes(value) ? value : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readStored);

  const setLang = useCallback((next) => {
    if (!LANGS.includes(next)) return;
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage disabled: the choice lasts for this visit only */
    }
  }, []);

  // Only the mobile customer app is translated. On the desktop site everything
  // stays English, including the shared review form and the page language.
  const isMobile = useIsMobile();
  const active = isMobile ? lang : DEFAULT_LANG;

  useEffect(() => {
    document.documentElement.lang = active;
  }, [active]);

  const t = useCallback((key, vars) => translate(active, key, vars), [active]);
  const value = useMemo(() => ({ lang: active, setLang, t, locale: localeFor(active) }), [active, setLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export default LanguageProvider;
