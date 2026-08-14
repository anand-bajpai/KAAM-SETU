import test from "node:test";
import assert from "node:assert/strict";
import { ServiceError, _internal } from "../adminBooking.service.js";

/**
 * Covers the pure, DB-free logic in adminBooking.service.js: pagination
 * clamping, the query-param whitelist, and the terminal-status guard.
 * Run with:
 *
 *   node --test src/services/__tests__/adminBooking.service.unit.test.js
 *
 * DB-dependent scenarios (scope enforcement, worker eligibility,
 * assignment/reassignment, notification fan-out, search — spec section
 * 36, test cases 1-17) need a running MongoDB and are documented
 * instead in backend/PHASE_9B_TEST_PLAN.md, since this sandbox has no
 * database (same constraint noted in category.service.unit.test.js).
 */

const { clampPage, clampLimit, buildWhitelistedFilter, isValidId, TERMINAL_STATUSES } = _internal;

test("clampPage: defaults to 1, floors at 1, ignores garbage", () => {
  assert.equal(clampPage(undefined), 1);
  assert.equal(clampPage("0"), 1);
  assert.equal(clampPage("-5"), 1);
  assert.equal(clampPage("abc"), 1);
  assert.equal(clampPage("3"), 3);
});

test("clampLimit: defaults to 20, caps at 50", () => {
  assert.equal(clampLimit(undefined), 20);
  // "0" parses to a falsy 0, which (same convention as
  // services/workerSearch.service.js#clampLimit) falls back to the
  // default rather than clamping down to 1 — 0 was never a meaningful
  // "give me nothing" request in this codebase.
  assert.equal(clampLimit("0"), 20);
  assert.equal(clampLimit("999"), 50);
  assert.equal(clampLimit("35"), 35);
  assert.equal(clampLimit("abc"), 20);
});

test("clampLimit: a negative-but-parseable value floors at 1", () => {
  assert.equal(clampLimit("-5"), 1);
});

test("buildWhitelistedFilter: only known keys pass through", () => {
  const filter = buildWhitelistedFilter({
    status: "pending",
    paymentStatus: "paid",
    city: "Noida",
    $where: "malicious", // must never leak into the Mongo filter
    __proto__: { polluted: true },
  });
  assert.deepEqual(filter, { status: "pending", paymentStatus: "paid", city: "Noida" });
  assert.equal(filter.$where, undefined);
});

test("buildWhitelistedFilter: 'service' query param maps onto Booking.category", () => {
  const filter = buildWhitelistedFilter({ service: "electrician" });
  assert.deepEqual(filter, { category: "electrician" });
});

test("buildWhitelistedFilter: ignores a malformed worker id", () => {
  const filter = buildWhitelistedFilter({ worker: "not-an-object-id" });
  assert.equal(filter.worker, undefined);
});

test("buildWhitelistedFilter: dateFrom/dateTo builds a createdAt range", () => {
  const filter = buildWhitelistedFilter({ dateFrom: "2026-01-01", dateTo: "2026-01-31" });
  assert.ok(filter.createdAt.$gte instanceof Date);
  assert.ok(filter.createdAt.$lte instanceof Date);
});

test("isValidId: rejects non-ObjectId strings", () => {
  assert.equal(isValidId("507f1f77bcf86cd799439011"), true);
  assert.equal(isValidId("nope"), false);
  assert.equal(isValidId(undefined), false);
});

test("TERMINAL_STATUSES: matches the states assignment/cancel must block", () => {
  assert.deepEqual(TERMINAL_STATUSES.sort(), ["cancelled", "completed", "rejected"].sort());
});

test("ServiceError: carries an HTTP status alongside the message", () => {
  const err = new ServiceError(409, "Cannot assign a worker to a booking in 'completed' state");
  assert.equal(err.status, 409);
  assert.ok(err instanceof Error);
});
