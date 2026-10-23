import test from "node:test";
import assert from "node:assert/strict";
import {
  QUICK_RING_SECONDS,
  categoryLabel,
  formatCountdown,
  isOfferOpen,
  isQuickJob,
  ringSecondsLeft,
} from "../quickJob.js";

test("the ring lasts one minute", () => {
  assert.equal(QUICK_RING_SECONDS, 60);
});

test("ringSecondsLeft counts down from 60 and stops at 0", () => {
  const start = 1_000_000;
  assert.equal(ringSecondsLeft(start, start), 60);
  assert.equal(ringSecondsLeft(start, start + 999), 60);
  assert.equal(ringSecondsLeft(start, start + 1000), 59);
  assert.equal(ringSecondsLeft(start, start + 59_000), 1);
  assert.equal(ringSecondsLeft(start, start + 60_000), 0);
  assert.equal(ringSecondsLeft(start, start + 999_000), 0, "never negative");
});

test("isOfferOpen is true only for a pending job before its deadline", () => {
  const now = Date.parse("2026-10-23T10:00:00Z");
  const open = { status: "pending", quickJob: true, quickJobExpiresAt: new Date(now + 60_000).toISOString() };
  assert.equal(isOfferOpen(open, now), true);
  assert.equal(isOfferOpen({ ...open, quickJobExpiresAt: new Date(now - 1).toISOString() }, now), false, "expired");
  assert.equal(isOfferOpen({ ...open, status: "accepted" }, now), false, "already accepted");
  assert.equal(isOfferOpen({ ...open, quickJobExpiresAt: undefined }, now), false, "no deadline");
});

test("isQuickJob reads the flag and nothing else", () => {
  assert.equal(isQuickJob({ quickJob: true }), true);
  assert.equal(isQuickJob({ quickJob: false }), false);
  assert.equal(isQuickJob({}), false);
  assert.equal(isQuickJob(undefined), false);
});

test("formatCountdown renders minutes and seconds", () => {
  assert.equal(formatCountdown(125_000), "2:05");
  assert.equal(formatCountdown(59_900), "0:59");
  assert.equal(formatCountdown(-5), "0:00");
});

test("categoryLabel title-cases a slug", () => {
  assert.equal(categoryLabel("ac-repair"), "Ac Repair");
  assert.equal(categoryLabel("electrician"), "Electrician");
  assert.equal(categoryLabel(""), "");
});
