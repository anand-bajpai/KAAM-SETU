import test from "node:test";
import assert from "node:assert/strict";
import { resolveScheduledFor, parseBusinessDateTime, BUSINESS_UTC_OFFSET } from "../booking.controller.js";

// Expected values are written in UTC explicitly, so these tests do not depend on
// the timezone of the machine that runs them.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Today's calendar date in India (YYYY-MM-DD), computed at run time. */
function istDateOffset(days) {
  return new Date(Date.now() + IST_OFFSET_MS + days * ONE_DAY_MS).toISOString().slice(0, 10);
}

test("business offset is India Standard Time", () => {
  assert.equal(BUSINESS_UTC_OFFSET, "+05:30");
});

test("naive date + time is read as IST, not the server's zone (10:00 IST is 04:30Z)", () => {
  const parsed = resolveScheduledFor({ scheduledDate: "2099-10-25", scheduledTime: "10:00" });
  assert.equal(parsed.toISOString(), "2099-10-25T04:30:00.000Z");
});

test("naive date-time with seconds is also read as IST", () => {
  assert.equal(parseBusinessDateTime("2099-10-25T10:00:30").toISOString(), "2099-10-25T04:30:30.000Z");
});

test("a value that already carries an offset or Z is left exactly as given", () => {
  assert.equal(parseBusinessDateTime("2099-10-25T10:00:00Z").toISOString(), "2099-10-25T10:00:00.000Z");
  assert.equal(parseBusinessDateTime("2099-10-25T10:00:00+00:00").toISOString(), "2099-10-25T10:00:00.000Z");
});

test("date-only request for a future day is accepted", () => {
  const parsed = resolveScheduledFor({ scheduledDate: "2099-10-25" });
  assert.equal(parsed.toISOString(), "2099-10-24T18:30:00.000Z"); // start of 25 Oct IST
});

test("date-only request for today (IST) is accepted until the end of that day", () => {
  const today = istDateOffset(0);
  const parsed = resolveScheduledFor({ scheduledDate: today });
  assert.notEqual(parsed, null);
  assert.ok(parsed.getTime() + ONE_DAY_MS - 1 >= Date.now());
});

test("date-only request for a past day is rejected", () => {
  assert.equal(resolveScheduledFor({ scheduledDate: istDateOffset(-1) }), null);
  assert.equal(resolveScheduledFor({ scheduledDate: "2020-01-01" }), null);
});

test("date + time earlier than now is rejected even on the same day", () => {
  const earlier = new Date(Date.now() - 3 * 60 * 60 * 1000 + IST_OFFSET_MS);
  const hh = String(earlier.getUTCHours()).padStart(2, "0");
  const mm = String(earlier.getUTCMinutes()).padStart(2, "0");
  assert.equal(resolveScheduledFor({ scheduledDate: istDateOffset(0), scheduledTime: `${hh}:${mm}` }), null);
});

test("no schedule given returns undefined; garbage returns null", () => {
  assert.equal(resolveScheduledFor({}), undefined);
  assert.equal(resolveScheduledFor({ scheduledDate: "not-a-date" }), null);
  assert.equal(resolveScheduledFor({ scheduledDate: "2099-13-45" }), null);
});
