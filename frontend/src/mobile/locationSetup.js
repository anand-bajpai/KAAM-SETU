/**
 * Whether the phone app should ask for live location right after sign-in.
 * It is asked once per device. A saved location, or an earlier answer (allowed,
 * typed or skipped), means it is not asked again. Only customers are asked.
 */
const PROMPTED_KEY = "kaamsetu.locationPrompted";

export function wasLocationPrompted() {
  try {
    return localStorage.getItem(PROMPTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLocationPrompted() {
  try {
    localStorage.setItem(PROMPTED_KEY, "1");
  } catch {
    /* storage disabled: the question may show again next sign-in */
  }
}

export function shouldAskLocation({ role, savedLocation }) {
  if (role && role !== "user") return false;
  if (savedLocation) return false;
  return !wasLocationPrompted();
}
