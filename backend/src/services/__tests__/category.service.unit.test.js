import test from "node:test";
import assert from "node:assert/strict";
import { slugify, ServiceError } from "../category.service.js";

/**
 * These cover the pure, DB-free logic in category.service.js (slug
 * generation + the shape of ServiceError). Run with:
 *
 *   node --test src/services/__tests__/category.service.unit.test.js
 *
 * The DB-dependent scenarios (create/update/status/duplicate slug,
 * permission enforcement, etc. — spec section 15, test cases 4-9) need
 * a running MongoDB and are documented instead in
 * backend/PHASE_9A_TEST_PLAN.md, since this sandbox has no database
 * and no test framework was already installed in the project.
 */

test("slugify: lowercases and hyphenates", () => {
  assert.equal(slugify("Electrician"), "electrician");
  assert.equal(slugify("AC Repair"), "ac-repair");
});

test("slugify: collapses non-alphanumeric runs into a single hyphen", () => {
  assert.equal(slugify("Home & Garden!!"), "home-garden");
  assert.equal(slugify("  Deep   Cleaning  "), "deep-cleaning");
});

test("slugify: strips leading/trailing hyphens", () => {
  assert.equal(slugify("-- CCTV Install --"), "cctv-install");
});

test("slugify: name with no letters/numbers yields an empty slug (caller must reject)", () => {
  assert.equal(slugify("!!!"), "");
});

test("ServiceError: carries an HTTP status alongside the message", () => {
  const err = new ServiceError(409, "A category with this name already exists");
  assert.equal(err.status, 409);
  assert.equal(err.message, "A category with this name already exists");
  assert.ok(err instanceof Error);
});
