/**
 * ============================================================
 * PHONE NORMALIZATION — PHASE 14F
 * ============================================================
 *
 * Single source of truth for turning a user-supplied phone number
 * into the canonical form stored on User.phone and matched against
 * during phone login. Reused by register(), registerWorker(),
 * updateProfile(), and login() in auth.controller.js so there is
 * exactly one normalization rule — never re-implemented ad hoc.
 *
 * Rules (intentionally simple — this is normalization, not a full
 * international phone library, which is out of scope for this
 * phase):
 * - Strips spaces, hyphens, parentheses, dots.
 * - Keeps a single leading "+" if present.
 * - Assumes India (+91) as the default country when a 10-digit
 *   national number is given, since KaamSetu currently only serves
 *   Indian cities (see constants — CitiesWeServe). This mirrors how
 *   the platform already treats phone as an Indian mobile number
 *   everywhere else (no country-code selector exists in the UI).
 * ============================================================
 */

const DEFAULT_COUNTRY_CODE = "+91";

/**
 * Strips everything except digits and a single leading "+".
 */
function stripFormatting(raw) {
  const trimmed = String(raw || "").trim();
  const hasPlus = trimmed.startsWith("+");
  const digitsOnly = trimmed.replace(/\D/g, "");
  return hasPlus ? `+${digitsOnly}` : digitsOnly;
}

/**
 * Normalizes a phone number to a canonical string form, or returns
 * an empty string for empty/undefined input (phone remains optional
 * platform-wide — this never invents a value).
 */
export function normalizePhone(raw) {
  if (raw === undefined || raw === null || raw === "") return "";

  const stripped = stripFormatting(raw);
  if (!stripped) return "";

  if (stripped.startsWith("+")) {
    return stripped;
  }

  // 10-digit Indian mobile number, no country code supplied.
  if (stripped.length === 10) {
    return `${DEFAULT_COUNTRY_CODE}${stripped}`;
  }

  // 11 digits starting with a trunk "0" (common local formatting).
  if (stripped.length === 11 && stripped.startsWith("0")) {
    return `${DEFAULT_COUNTRY_CODE}${stripped.slice(1)}`;
  }

  // 12 digits already carrying the "91" country code without "+".
  if (stripped.length === 12 && stripped.startsWith("91")) {
    return `+${stripped}`;
  }

  // Fall back to digits-only — still consistent/comparable even if
  // it doesn't match a known Indian format (e.g. a future
  // international user).
  return stripped;
}

/**
 * Loose shape check — not exhaustive validation, just enough to
 * reject obvious garbage before it reaches the database. Empty
 * string is valid (phone is optional).
 */
export function isValidPhone(normalized) {
  if (normalized === "") return true;
  // Must carry a country code (normalizePhone adds +91 to a 10-digit Indian
  // mobile). A bare 8-9 digit number has no code and could never be used to
  // log in, so it is rejected here rather than stored.
  return /^\+\d{8,15}$/.test(normalized);
}

/**
 * True when the given identifier looks like an email address rather
 * than a phone number. Used by login() to decide which field to
 * query against — deliberately simple (contains "@") since the
 * email field itself is validated properly at registration time.
 */
export function looksLikeEmail(identifier) {
  return typeof identifier === "string" && identifier.includes("@");
}
