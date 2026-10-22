import test from "node:test";
import assert from "node:assert/strict";
import { formatBookingWhen } from "../bookingWhen.js";

test("a booking with no time (stored at midnight) is not shown as 12:00 am", () => {
  const midnight = new Date(2026, 9, 25, 0, 0).toISOString();
  const label = formatBookingWhen(midnight);
  assert.match(label, /time to be confirmed/);
  assert.doesNotMatch(label, /12:00/);
});

test("a booking with a chosen time shows that time", () => {
  const ten = new Date(2026, 9, 25, 10, 0).toISOString();
  assert.match(formatBookingWhen(ten), /10:00/);
});

test("missing or invalid values give the fallback text", () => {
  assert.equal(formatBookingWhen(undefined), "No preferred time given");
  assert.equal(formatBookingWhen("not a date"), "No preferred time given");
});
