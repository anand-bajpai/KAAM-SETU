import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  AuditLogQueryError,
  clampPage,
  clampLimit,
  isValidObjectId,
  buildDateRangeFilter,
  buildWhitelistedFilter,
  buildSearchFilter,
} from "../auditLog.service.js";

/**
 * PHASE 10C-2 — covers the pure, DB-free query-building logic in
 * auditLog.service.js (pagination clamping, whitelist filter
 * building, date validation, ObjectId validation, search regex
 * escaping). Same convention as category.service.unit.test.js:
 * DB-dependent scenarios (scope enforcement across resource types,
 * actual Mongo queries) need a running MongoDB and are documented
 * instead in backend/PHASE_10C-2_TEST_PLAN.md.
 *
 *   node --test src/services/__tests__/auditLog.service.unit.test.js
 */

// ------------------------------------------------------------
// AuditLogQueryError
// ------------------------------------------------------------

test("AuditLogQueryError: carries an HTTP status alongside the message", () => {
  const err = new AuditLogQueryError(400, "Invalid audit log id");
  assert.equal(err.status, 400);
  assert.equal(err.message, "Invalid audit log id");
  assert.ok(err instanceof Error);
});

// ------------------------------------------------------------
// pagination (spec section 6, security test 7/8)
// ------------------------------------------------------------

test("clampPage: defaults to 1 for missing/invalid/non-positive input", () => {
  assert.equal(clampPage(undefined), 1);
  assert.equal(clampPage("abc"), 1);
  assert.equal(clampPage(0), 1);
  assert.equal(clampPage(-5), 1);
  assert.equal(clampPage("-5"), 1);
});

test("clampPage: passes through a valid positive integer", () => {
  assert.equal(clampPage(3), 3);
  assert.equal(clampPage("7"), 7);
});

test("clampLimit: defaults to 20 for missing/invalid input", () => {
  assert.equal(clampLimit(undefined), 20);
  assert.equal(clampLimit("abc"), 20);
  assert.equal(clampLimit(0), 20);
  assert.equal(clampLimit(-10), 20);
});

test("clampLimit: never exceeds the maximum of 100 (spec security test 8)", () => {
  assert.equal(clampLimit(100), 100);
  assert.equal(clampLimit(101), 100);
  assert.equal(clampLimit(100000), 100);
});

test("clampLimit: passes through a valid in-range value", () => {
  assert.equal(clampLimit(35), 35);
});

// ------------------------------------------------------------
// ObjectId validation (spec sections 10-11, security test 9)
// ------------------------------------------------------------

test("isValidObjectId: accepts a real ObjectId string", () => {
  assert.equal(isValidObjectId(new mongoose.Types.ObjectId().toString()), true);
});

test("isValidObjectId: rejects garbage / non-string input", () => {
  assert.equal(isValidObjectId("not-an-id"), false);
  assert.equal(isValidObjectId(""), false);
  assert.equal(isValidObjectId(12345), false);
  assert.equal(isValidObjectId(null), false);
  assert.equal(isValidObjectId(undefined), false);
});

// ------------------------------------------------------------
// date range validation (spec section 9, security test 10)
// ------------------------------------------------------------

test("buildDateRangeFilter: returns null when neither date is given", () => {
  assert.equal(buildDateRangeFilter(undefined, undefined), null);
});

test("buildDateRangeFilter: dateFrom only -> createdAt >= dateFrom", () => {
  const result = buildDateRangeFilter("2026-08-01", undefined);
  assert.ok(result.createdAt.$gte instanceof Date);
  assert.equal(result.createdAt.$lte, undefined);
});

test("buildDateRangeFilter: dateTo only -> createdAt <= end-of-day dateTo", () => {
  const result = buildDateRangeFilter(undefined, "2026-08-15");
  assert.ok(result.createdAt.$lte instanceof Date);
  assert.equal(result.createdAt.$lte.getHours(), 23);
  assert.equal(result.createdAt.$lte.getMinutes(), 59);
});

test("buildDateRangeFilter: both dates -> a full range", () => {
  const result = buildDateRangeFilter("2026-08-01", "2026-08-15");
  assert.ok(result.createdAt.$gte instanceof Date);
  assert.ok(result.createdAt.$lte instanceof Date);
});

test("buildDateRangeFilter: invalid dateFrom throws a 400 AuditLogQueryError", () => {
  assert.throws(() => buildDateRangeFilter("not-a-date", undefined), (err) => {
    assert.ok(err instanceof AuditLogQueryError);
    assert.equal(err.status, 400);
    return true;
  });
});

test("buildDateRangeFilter: invalid dateTo throws a 400 AuditLogQueryError", () => {
  assert.throws(() => buildDateRangeFilter(undefined, "not-a-date"), (err) => {
    assert.ok(err instanceof AuditLogQueryError);
    assert.equal(err.status, 400);
    return true;
  });
});

// ------------------------------------------------------------
// whitelisted filter (spec sections 7, 12; security test 9-11)
// ------------------------------------------------------------

test("buildWhitelistedFilter: only whitelisted keys ever reach the filter", () => {
  const filter = buildWhitelistedFilter({
    action: "WORKER_APPROVED",
    resourceType: "Booking",
    // Not on the whitelist — must be silently ignored, never passed through.
    $where: "malicious",
    randomField: "should not appear",
  });
  assert.equal(filter.action, "WORKER_APPROVED");
  assert.equal(filter.resourceType, "Booking");
  assert.equal(filter.$where, undefined);
  assert.equal(filter.randomField, undefined);
});

test("buildWhitelistedFilter: rejects an invalid actorRole with a 400", () => {
  assert.throws(() => buildWhitelistedFilter({ actorRole: "$ne" }), (err) => {
    assert.ok(err instanceof AuditLogQueryError);
    assert.equal(err.status, 400);
    return true;
  });
});

test("buildWhitelistedFilter: accepts a valid actorRole", () => {
  const filter = buildWhitelistedFilter({ actorRole: "admin" });
  assert.equal(filter.actorRole, "admin");
});

test("buildWhitelistedFilter: rejects a malformed 'actor' id with a 400 (never passed to Mongo as-is)", () => {
  assert.throws(() => buildWhitelistedFilter({ actor: "; DROP TABLE users;" }), (err) => {
    assert.ok(err instanceof AuditLogQueryError);
    assert.equal(err.status, 400);
    return true;
  });
});

test("buildWhitelistedFilter: rejects a malformed 'resourceId' with a 400", () => {
  assert.throws(() => buildWhitelistedFilter({ resourceId: "not-an-id" }), (err) => {
    assert.ok(err instanceof AuditLogQueryError);
    assert.equal(err.status, 400);
    return true;
  });
});

test("buildWhitelistedFilter: accepts valid ObjectId strings for actor/resourceId", () => {
  const id = new mongoose.Types.ObjectId().toString();
  const filter = buildWhitelistedFilter({ actor: id, resourceId: id });
  assert.equal(filter.actor.toString(), id);
  assert.equal(filter.resourceId.toString(), id);
});

// ------------------------------------------------------------
// search (spec section 8)
// ------------------------------------------------------------

test("buildSearchFilter: returns null for empty/whitespace-only search", () => {
  assert.equal(buildSearchFilter(""), null);
  assert.equal(buildSearchFilter("   "), null);
  assert.equal(buildSearchFilter(undefined), null);
});

test("buildSearchFilter: only searches the whitelisted safe fields", () => {
  const result = buildSearchFilter("approved");
  const fields = result.$or.map((clause) => Object.keys(clause)[0]);
  assert.deepEqual(fields.sort(), ["action", "description", "resourceType"]);
});

test("buildSearchFilter: special regex characters in the search term are escaped, not executed as regex", () => {
  const result = buildSearchFilter("a.*evil(");
  // Every clause's pattern source should contain the ESCAPED form —
  // i.e. the raw metacharacters must not appear unescaped.
  for (const clause of result.$or) {
    const pattern = Object.values(clause)[0];
    assert.ok(pattern instanceof RegExp);
    assert.ok(pattern.source.includes("\\.\\*evil\\("));
  }
});

test("buildSearchFilter: caps an excessively long search term", () => {
  const long = "a".repeat(5000);
  const result = buildSearchFilter(long);
  const pattern = Object.values(result.$or[0])[0];
  // Escaped output can be up to 2x the capped input length (every
  // char could become a 2-char escape sequence) — assert the RAW term
  // itself was capped at 200 chars before escaping.
  assert.ok(pattern.source.length <= 400);
});
