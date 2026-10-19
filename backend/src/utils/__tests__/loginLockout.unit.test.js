import test from "node:test";
import assert from "node:assert/strict";
import { isLockedOut, lockoutMinutesRemaining, LOGIN_MAX_FAILURES, LOGIN_LOCK_MINUTES } from "../loginLockout.js";

const NOW = Date.parse("2026-10-17T10:00:00.000Z");

test("policy constants: five failures lock for fifteen minutes", () => {
  assert.equal(LOGIN_MAX_FAILURES, 5);
  assert.equal(LOGIN_LOCK_MINUTES, 15);
});

test("no lock set: not locked", () => {
  assert.equal(isLockedOut({ lockedUntil: null }, NOW), false);
  assert.equal(isLockedOut({}, NOW), false);
  assert.equal(isLockedOut(null, NOW), false);
});

test("lock in the future: locked", () => {
  assert.equal(isLockedOut({ lockedUntil: new Date(NOW + 60000) }, NOW), true);
});

test("lock that expires exactly now: not locked", () => {
  assert.equal(isLockedOut({ lockedUntil: new Date(NOW) }, NOW), false);
});

test("lock in the past: not locked", () => {
  assert.equal(isLockedOut({ lockedUntil: new Date(NOW - 1) }, NOW), false);
});

test("minutes remaining round up and never fall below one", () => {
  assert.equal(lockoutMinutesRemaining({ lockedUntil: new Date(NOW + 60000) }, NOW), 1);
  assert.equal(lockoutMinutesRemaining({ lockedUntil: new Date(NOW + 61000) }, NOW), 2);
  assert.equal(lockoutMinutesRemaining({ lockedUntil: new Date(NOW + 1) }, NOW), 1);
  assert.equal(lockoutMinutesRemaining({ lockedUntil: new Date(NOW + 15 * 60000) }, NOW), 15);
});
