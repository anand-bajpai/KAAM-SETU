/**
 * Quick jobs: a customer's "Get instant service" request. The assigned worker
 * hears a ring alert for QUICK_RING_SECONDS, and the request stays open to
 * accept until the server's offer deadline (quickJobExpiresAt).
 */

export const QUICK_RING_SECONDS = 60;

/** Vibrate 600ms, pause 300ms, three times; repeated while the alert is open. */
export const QUICK_VIBRATE_PATTERN = [600, 300, 600, 300, 600];
export const QUICK_VIBRATE_REPEAT_MS = 2000;

export function isQuickJob(booking) {
  return Boolean(booking?.quickJob);
}

/** Still pending and the server's offer deadline has not passed. */
export function isOfferOpen(booking, now = Date.now()) {
  if (booking?.status !== "pending" || !booking.quickJobExpiresAt) return false;
  return new Date(booking.quickJobExpiresAt).getTime() > now;
}

/** Whole seconds left in the ring window, counting down from `total`. */
export function ringSecondsLeft(startedAt, now = Date.now(), total = QUICK_RING_SECONDS) {
  const elapsed = Math.floor((now - startedAt) / 1000);
  return Math.min(total, Math.max(0, total - elapsed));
}

/** "2:05" style countdown for the offer deadline. */
export function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

/** "ac-repair" -> "Ac Repair". Same display the Jobs list uses, with title case. */
export function categoryLabel(slug = "") {
  return String(slug)
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
