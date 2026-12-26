/**
 * Booking-form draft (Phase 4). The customer's typed details are kept in sessionStorage so a
 * session that ends mid-form (token expiry, re-login) does not wipe what they entered.
 *
 * sessionStorage, not localStorage: it is scoped to this tab and cleared when the tab closes.
 * The draft holds only the form's own fields (no tokens, no identifiers, no worker id) and each
 * field is length-limited. Storage failures are swallowed: the form still works without a draft.
 */

export const BOOKING_DRAFT_KEY = "kaamsetu.bookingDraft.v1";

// The unscoped legacy draft has no reliable owner. Never restore it on a shared device.
export function bookingSession() {
  try {
    const storage = window.sessionStorage;
    storage.removeItem(BOOKING_DRAFT_KEY);
    return storage;
  } catch {
    return null;
  }
}

function draftKey(owner) {
  return owner ? BOOKING_DRAFT_KEY + "." + owner : BOOKING_DRAFT_KEY;
}

const FIELD_LIMITS = {
  category: 60,
  description: 2000,
  address: 300,
  city: 100,
  scheduledDate: 10,
  scheduledTime: 5,
};

/** Keeps only known string fields, truncated to their limits. Returns null if nothing usable remains. */
export function sanitizeBookingDraft(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const [key, max] of Object.entries(FIELD_LIMITS)) {
    const value = raw[key];
    if (typeof value === "string") out[key] = value.slice(0, max);
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function saveBookingDraft(storage, form, owner) {
  if (!storage) return;
  const clean = sanitizeBookingDraft(form);
  // category is a dropdown with a default, so it is not customer input: a draft counts only when something was typed.
  const hasContent = clean && Object.entries(clean).some(([key, v]) => key !== "category" && v.trim() !== "");
  try {
    if (hasContent) storage.setItem(draftKey(owner), JSON.stringify(clean));
    else storage.removeItem(draftKey(owner));
  } catch {
    // Quota exceeded or storage disabled: continue without a draft.
  }
}

export function loadBookingDraft(storage, owner) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftKey(owner));
    return raw ? sanitizeBookingDraft(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function clearBookingDraft(storage, owner) {
  if (!storage) return;
  try {
    storage.removeItem(draftKey(owner));
  } catch {
    // Nothing to clear.
  }
}
