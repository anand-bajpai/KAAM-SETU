import { MESSAGES } from "./messages.js";

/** Languages the customer app supports. English is the default. */
export const LANGS = ["en", "hi"];
export const DEFAULT_LANG = "en";

/**
 * Looks up a message for a language and fills in {placeholders}. Falls back to
 * English, then to the key itself, so a missing string never shows blank.
 */
export function translate(lang, key, vars = {}) {
  const table = MESSAGES[lang] || MESSAGES[DEFAULT_LANG];
  const template = table[key] ?? MESSAGES[DEFAULT_LANG][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] !== undefined ? String(vars[name]) : match));
}

/** Translator for code that runs outside React (pure helpers and their tests). */
export const defaultT = (key, vars) => translate(DEFAULT_LANG, key, vars);

/** `base.one` for a count of 1, `base.other` otherwise. */
export function plural(t, base, count) {
  return t(`${base}.${count === 1 ? "one" : "other"}`, { count });
}

/** Locale used for dates and numbers shown to the customer. */
export function localeFor(lang) {
  return lang === "hi" ? "hi-IN" : "en-IN";
}

/**
 * Category names come from the database in English. Hindi uses a translation
 * when one exists; otherwise the database name is shown.
 */
export function translateCategory(lang, slug, fallback) {
  if (lang !== "hi") return fallback;
  return MESSAGES.hi[`category.${slug}`] || fallback;
}
