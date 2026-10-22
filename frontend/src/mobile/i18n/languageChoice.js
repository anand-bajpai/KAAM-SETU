/**
 * Remembers that the customer has picked a language. The first-run language
 * screen is shown until this is set; after that the app opens straight to the
 * welcome screen. Language can still be changed later in Settings.
 */
const KEY = "kaamsetu.langChosen";

export function hasChosenLanguage() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markLanguageChosen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* storage disabled: the language screen simply shows again next time */
  }
}
