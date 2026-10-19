/**
 * Account lockout after repeated failed sign-ins (Phase 3, BASELINE B-3).
 *
 * The per-IP limiter alone does not stop a distributed attack on one account. Five consecutive
 * failed passwords lock the account for LOGIN_LOCK_MINUTES. A successful sign-in clears the
 * counter. While locked, the password is not checked at all, so a locked account reveals nothing
 * about whether a guess was right.
 */

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MINUTES = 15;

export function isLockedOut(user, nowMs = Date.now()) {
  return Boolean(user?.lockedUntil) && new Date(user.lockedUntil).getTime() > nowMs;
}

/** Whole minutes left on the lock, at least 1 while locked. */
export function lockoutMinutesRemaining(user, nowMs = Date.now()) {
  const remainingMs = new Date(user.lockedUntil).getTime() - nowMs;
  return Math.max(1, Math.ceil(remainingMs / 60000));
}
