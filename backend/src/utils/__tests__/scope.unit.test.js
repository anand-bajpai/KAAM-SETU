import test from "node:test";
import assert from "node:assert/strict";
import { applyCityScope, cityScopeFilter } from "../scope.js";

/**
 * Regression coverage for the admin city-scope composition bug (see
 * __integration_tests__/adminCityScope.integration.test.js for the
 * end-to-end version against a real database). The core property under
 * test: request-supplied criteria can never replace or widen the scope.
 * Run with: node --test src/utils/__tests__/scope.unit.test.js
 */

const admin = { role: "admin", adminProfile: { managedCities: ["Ghaziabad"] } };
const adminNoCities = { role: "admin", adminProfile: { managedCities: [] } };
const superAdmin = { role: "super_admin" };

test("applyCityScope: admin scope is ANDed, not overwritten by a request city", () => {
  const filter = applyCityScope(admin, "city", { city: "Delhi" });
  assert.deepEqual(filter, {
    $and: [{ city: { $in: ["Ghaziabad"] } }, { city: "Delhi" }],
  });
});

test("applyCityScope: scope stays intact even when criteria use the same key", () => {
  const scope = cityScopeFilter(admin, "workerProfile.city");
  const filter = applyCityScope(admin, "workerProfile.city", { "workerProfile.city": "Delhi" });
  assert.ok(Array.isArray(filter.$and), "scope must remain a separate conjunct");
  assert.deepEqual(filter.$and[0], scope);
});

test("applyCityScope: admin with no managed cities matches nothing (fail closed)", () => {
  const filter = applyCityScope(adminNoCities, "city", { status: "pending" });
  assert.deepEqual(filter, {
    $and: [{ city: { $in: [] } }, { status: "pending" }],
  });
});

test("applyCityScope: admin with no criteria returns just the scope", () => {
  assert.deepEqual(applyCityScope(admin, "city", {}), { city: { $in: ["Ghaziabad"] } });
});

test("applyCityScope: super_admin is unrestricted and keeps criteria as-is", () => {
  assert.deepEqual(applyCityScope(superAdmin, "city", { city: "Delhi" }), { city: "Delhi" });
  assert.deepEqual(applyCityScope(superAdmin, "city", {}), {});
});

test("applyCityScope: does not mutate its criteria argument", () => {
  const criteria = { city: "Delhi" };
  applyCityScope(admin, "city", criteria);
  assert.deepEqual(criteria, { city: "Delhi" });
});
