/**
 * Turns a Google ID-token verification error into the message the customer sees.
 *
 * Most rejections keep the generic text. A phone whose clock is wrong makes a
 * fresh Google token look "used too early" or "too late", so that case gets
 * advice the person can act on. The match is loose on purpose: the exact wording
 * depends on the Google library version.
 */
export const GENERIC_GOOGLE_FAILURE = "Google sign-in failed. Please try again.";
export const CLOCK_GOOGLE_FAILURE =
  "Your phone's date and time look wrong. Turn on automatic date & time, then try Google sign-in again.";

const CLOCK_PATTERN = /too early|too late|not yet valid|expired/i;

export function isClockRejection(err) {
  return CLOCK_PATTERN.test(String(err?.message || ""));
}

export function googleRejectionMessage(err) {
  return isClockRejection(err) ? CLOCK_GOOGLE_FAILURE : GENERIC_GOOGLE_FAILURE;
}
