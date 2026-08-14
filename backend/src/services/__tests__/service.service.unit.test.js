import test from "node:test";
import assert from "node:assert/strict";
import { slugify, ServiceError } from "../service.service.js";

/**
 * These cover the pure, DB-free logic in service.service.js. Run with:
 *
 *   node --test src/services/__tests__/service.service.unit.test.js
 *
 * The DB-dependent scenarios (basePrice validation end-to-end,
 * category-existence check, duplicate slug, isActive filtering,
 * permission enforcement — spec section 15) need a running MongoDB and
 * are documented instead in backend/PHASE_9A_TEST_PLAN.md.
 */

test("slugify: lowercases and hyphenates", () => {
  assert.equal(slugify("Ceiling Fan Installation"), "ceiling-fan-installation");
});

test("slugify: collapses non-alphanumeric runs into a single hyphen", () => {
  assert.equal(slugify("MCB / Fuse Repair"), "mcb-fuse-repair");
});

test("ServiceError: carries an HTTP status alongside the message", () => {
  const err = new ServiceError(400, "basePrice must be >= 0");
  assert.equal(err.status, 400);
  assert.equal(err.message, "basePrice must be >= 0");
});
