import { roundMoney } from "./money.js";

/**
 * Upper bound for a single booking's final price (INR). Guards against
 * typos (an extra zero) and obviously abusive values; well below
 * Razorpay's per-order limit. Adjust here only.
 */
export const MAX_BOOKING_PRICE = 100000;

/**
 * Validates and normalizes a price sent by the client when a job is
 * completed. Accepts a finite number or a plain numeric string; rejects
 * everything else (booleans, arrays, objects, NaN/Infinity, "1e3",
 * hex, empty strings, zero/negative, above MAX_BOOKING_PRICE).
 *
 * @returns {{ ok: true, value: number } | { ok: false, message: string }}
 */
export function parseBookingPrice(raw) {
  let num;

  if (typeof raw === "number") {
    num = raw;
  } else if (typeof raw === "string" && /^\d+(\.\d{1,2})?$/.test(raw.trim())) {
    num = Number(raw.trim());
  } else {
    return { ok: false, message: "price must be a positive number (up to 2 decimal places)" };
  }

  if (!Number.isFinite(num) || num <= 0) {
    return { ok: false, message: "price must be greater than 0" };
  }
  if (num > MAX_BOOKING_PRICE) {
    return { ok: false, message: `price cannot exceed ₹${MAX_BOOKING_PRICE}` };
  }

  const value = roundMoney(num);
  if (value <= 0) {
    return { ok: false, message: "price must be greater than 0" };
  }
  return { ok: true, value };
}

export default parseBookingPrice;
