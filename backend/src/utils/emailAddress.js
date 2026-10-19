/**
 * Strict single-address validation for email recipients (Phase 3).
 *
 * The User schema's `match` regex (^[^\s@]+@[^\s@]+\.[^\s@]+$) accepts commas, angle
 * brackets, quotes, and similar characters in the domain part. Mail transports can split
 * or reinterpret such values (an address like "a@x.com,b@y.org" addresses two mailboxes),
 * which sends one-time codes and reset links to an address the account owner never gave.
 * This module accepts only one ordinary address. It is used at account creation and as a
 * guard inside sendEmail(), so no send can bypass it.
 */

const LOCAL_PART = /^[A-Za-z0-9._%+-]{1,64}$/;
const DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const TOP_LEVEL = /^[A-Za-z]{2,63}$/;

export function isStrictEmailAddress(value) {
  if (typeof value !== "string" || value.length < 3 || value.length > 254) return false;

  const at = value.indexOf("@");
  if (at < 1 || value.indexOf("@", at + 1) !== -1) return false; // exactly one "@"

  const local = value.slice(0, at);
  const domain = value.slice(at + 1);

  if (!LOCAL_PART.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;
  if (!labels.every((label) => DOMAIN_LABEL.test(label))) return false;
  return TOP_LEVEL.test(labels[labels.length - 1]);
}

/** Throws unless `to` is exactly one valid address. Called before any transport work. */
export function assertSingleRecipient(to) {
  if (!isStrictEmailAddress(to)) {
    throw new Error("Refusing to send: recipient is not a single valid email address");
  }
}
