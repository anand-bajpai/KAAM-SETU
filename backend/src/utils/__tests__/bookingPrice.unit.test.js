import test from "node:test";
import assert from "node:assert/strict";
import { parseBookingPrice, MAX_BOOKING_PRICE } from "../bookingPrice.js";

test("parseBookingPrice: accepts positive numbers and 2-dp numeric strings", () => {
  assert.deepEqual(parseBookingPrice(500), { ok: true, value: 500 });
  assert.deepEqual(parseBookingPrice("499.5"), { ok: true, value: 499.5 });
  assert.deepEqual(parseBookingPrice(" 10.25 "), { ok: true, value: 10.25 });
  assert.deepEqual(parseBookingPrice(MAX_BOOKING_PRICE), { ok: true, value: MAX_BOOKING_PRICE });
});

test("parseBookingPrice: rounds float noise to 2 decimals", () => {
  assert.equal(parseBookingPrice(0.1 + 0.2).value, 0.3);
});

test("parseBookingPrice: rejects invalid values", () => {
  for (const bad of [0, -1, NaN, Infinity, MAX_BOOKING_PRICE + 1, "", "  ", "abc", "1e3", "0x10", "10.999", "-5", null, undefined, true, [], {}, { $gt: 0 }, 0.001]) {
    assert.equal(parseBookingPrice(bad).ok, false, `expected ${String(JSON.stringify(bad))} to be rejected`);
  }
});
