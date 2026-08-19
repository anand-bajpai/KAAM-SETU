import test from "node:test";
import assert from "node:assert/strict";
import { TTL, CacheKeys } from "../cacheKeys.js";

test("CacheKeys.serviceList: distinct filters produce distinct keys", () => {
  const a = CacheKeys.serviceList({ search: "plumb", category: "cat1" });
  const b = CacheKeys.serviceList({ search: "electric", category: "cat1" });
  const c = CacheKeys.serviceList({ search: "plumb", category: "cat2" });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

test("CacheKeys.serviceList: undefined/empty/missing filters all collapse to the same key (no cache fragmentation)", () => {
  const noArgs = CacheKeys.serviceList();
  const emptyStrings = CacheKeys.serviceList({ search: "", category: "" });
  const undefinedValues = CacheKeys.serviceList({ search: undefined, category: undefined });
  assert.equal(noArgs, emptyStrings);
  assert.equal(noArgs, undefinedValues);
});

test("CacheKeys.categoryList: same normalization behavior as serviceList", () => {
  assert.equal(CacheKeys.categoryList(), CacheKeys.categoryList({ search: "" }));
  assert.notEqual(CacheKeys.categoryList({ search: "home" }), CacheKeys.categoryList({ search: "auto" }));
});

test("CacheKeys.serviceDetail / categoryDetail: keyed by id", () => {
  assert.equal(CacheKeys.serviceDetail("abc123"), "service:abc123");
  assert.equal(CacheKeys.categoryDetail("cat1"), "category:cat1");
});

test("CacheKeys.workersPublic: keyed by city+category, normalizes missing values", () => {
  const a = CacheKeys.workersPublic({ city: "Gorakhpur", category: "cleaning" });
  const b = CacheKeys.workersPublic({ city: "Gorakhpur", category: "plumbing" });
  assert.notEqual(a, b);
  assert.equal(CacheKeys.workersPublic(), CacheKeys.workersPublic({ city: undefined, category: undefined }));
});

test("CacheKeys.*Pattern: every pattern ends with a wildcard suitable for SCAN matching", () => {
  assert.ok(CacheKeys.serviceListPattern().endsWith(":*"));
  assert.ok(CacheKeys.categoryListPattern().endsWith(":*"));
  assert.ok(CacheKeys.workersPublicPattern().endsWith(":*"));
});

test("TTL: every configured TTL is a positive number of seconds", () => {
  for (const [name, value] of Object.entries(TTL)) {
    assert.equal(typeof value, "number", `${name} should be a number`);
    assert.ok(value > 0, `${name} should be > 0`);
  }
});

test("TTL: object is frozen (no accidental runtime mutation of shared constants)", () => {
  assert.throws(() => {
    "use strict";
    TTL.SERVICE_LIST = 999999;
  });
});
