import test from "node:test";
import assert from "node:assert/strict";
import { resolveAnalyticsRange, DashboardError, _internal } from "../dashboard.service.js";

/**
 * Covers the pure, DB-free logic in dashboard.service.js: analytics
 * date-range resolution/validation (spec sections 10, 21, 22, test
 * cases 12-14). Run with:
 *
 *   node --test src/services/__tests__/dashboard.service.unit.test.js
 *
 * DB-dependent scenarios (KPI counts, scope enforcement, permission
 * checks, aggregation correctness — spec section 39, test cases 1-11)
 * need a running MongoDB and are documented instead in
 * backend/PHASE_9D_TEST_PLAN.md, same constraint noted in
 * category.service.unit.test.js / adminBooking.service.unit.test.js.
 */

test("resolveAnalyticsRange: defaults to 7d when nothing is supplied", () => {
  const { range, from, to } = resolveAnalyticsRange({});
  assert.equal(range, "7d");
  assert.ok(from instanceof Date);
  assert.ok(to instanceof Date);
  assert.ok(from < to);
});

test("resolveAnalyticsRange: accepts range=30d", () => {
  const { range, from, to } = resolveAnalyticsRange({ range: "30d" });
  assert.equal(range, "30d");
  const spanDays = (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
  // Inclusive of "today", so ~29-30 days depending on time-of-day.
  assert.ok(spanDays >= 29 && spanDays <= 30);
});

test("resolveAnalyticsRange: rejects an unknown range value", () => {
  assert.throws(() => resolveAnalyticsRange({ range: "1y" }), DashboardError);
});

test("resolveAnalyticsRange: explicit from/to wins over range", () => {
  const { range, from, to } = resolveAnalyticsRange({
    range: "30d",
    from: "2026-08-01",
    to: "2026-08-05",
  });
  assert.equal(range, "custom");
  assert.equal(from.toISOString().slice(0, 10), "2026-08-01");
  assert.equal(to.toISOString().slice(0, 10), "2026-08-05");
});

test("resolveAnalyticsRange: rejects an invalid date string", () => {
  assert.throws(() => resolveAnalyticsRange({ from: "not-a-date" }), DashboardError);
});

test("resolveAnalyticsRange: rejects 'from' after 'to'", () => {
  assert.throws(
    () => resolveAnalyticsRange({ from: "2026-08-10", to: "2026-08-01" }),
    DashboardError
  );
});

test("resolveAnalyticsRange: rejects a custom range wider than the max (spec section 21)", () => {
  assert.throws(
    () => resolveAnalyticsRange({ from: "2026-01-01", to: "2026-12-31" }),
    DashboardError
  );
});

test("resolveAnalyticsRange: accepts a custom range right at the max boundary", () => {
  const to = new Date("2026-08-14T00:00:00.000Z");
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - _internal.MAX_CUSTOM_RANGE_DAYS);
  assert.doesNotThrow(() => resolveAnalyticsRange({ from: from.toISOString(), to: to.toISOString() }));
});

test("DashboardError: carries an HTTP status alongside the message", () => {
  const err = new DashboardError("range must be one of: 7d, 30d", 400);
  assert.equal(err.statusCode, 400);
  assert.equal(err.message, "range must be one of: 7d, 30d");
  assert.ok(err instanceof Error);
});
