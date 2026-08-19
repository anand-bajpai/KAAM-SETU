import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { getRedisClient, isRedisReady, closeRedis } from "../config/redis.js";
import * as cacheService from "../services/cacheService.js";
import { TTL, CacheKeys } from "../constants/cacheKeys.js";
import Service from "../models/Service.js";
import Category from "../models/Category.js";
import User from "../models/User.js";
import * as serviceController from "../controllers/service.controller.js";
import * as categoryController from "../controllers/category.controller.js";
import * as workerController from "../controllers/worker.controller.js";

/**
 * ============================================================
 * REAL REDIS INTEGRATION TESTS — PHASE 13A.5
 * ============================================================
 *
 * Unlike src/services/__tests__/cacheService.unit.test.js (which
 * only exercises the "Redis unavailable" fallback path and needs no
 * infrastructure), every test in this file talks to an ACTUAL
 * running Redis server over the network via REDIS_URL. Kept in a
 * separate __integration_tests__ folder, run as its own npm script
 * (see package.json's "test:integration"), and NEVER included in the
 * default "test" script — per spec section 22/21, the optional-
 * infrastructure integration suite must not make the main test suite
 * fail when Redis isn't configured.
 *
 * REQUIRES: REDIS_URL pointing at a real, reachable Redis instance.
 * If it isn't set, every test in this file is skipped (not failed) —
 * see the `skip` flag below.
 *
 * MongoDB is NOT required. The three cached HTTP endpoints
 * (services, categories, public workers) are tested by calling the
 * real, unmodified controller functions with a minimal fake
 * req/res, while stubbing only the Mongoose Model methods that would
 * otherwise need a live database connection (Service.find/findById,
 * Category.find/findById, User.find). This is the same technique
 * this project already uses to isolate route logic from the database
 * in other unit tests — see e.g. controllers/__tests__ fixtures — and
 * it means these tests never touch service.service.js's own exports
 * (which stay completely real), only the actual network/DB boundary.
 * ============================================================
 */

const skip = !process.env.REDIS_URL;
const describeSkipReason = skip
  ? "REDIS_URL is not set — skipping real Redis integration tests (see PHASE_13A5 report)"
  : undefined;

function fakeRes() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function fakeNext() {
  const calls = [];
  const next = (err) => calls.push(err);
  next.calls = calls;
  return next;
}

test("real redis: connects and authenticates successfully", { skip: describeSkipReason }, async () => {
  const client = getRedisClient();
  assert.ok(client, "expected a client instance when REDIS_URL is set");

  // Give the "ready" event a moment if this is the very first call in
  // the process.
  const deadline = Date.now() + 3000;
  while (!isRedisReady() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(isRedisReady(), true, "expected Redis to report ready — check REDIS_URL/credentials");

  const pong = await client.ping();
  assert.equal(pong, "PONG");
});

test("real redis: cacheService SET / GET round-trip", { skip: describeSkipReason }, async () => {
  const key = "integration:basic:set-get";
  const value = { hello: "world", n: 42 };

  const setOk = await cacheService.set(key, value, 30);
  assert.equal(setOk, true);

  const got = await cacheService.get(key);
  assert.deepEqual(got, value);

  await cacheService.del(key);
});

test("real redis: cacheService EXISTS reflects real key presence", { skip: describeSkipReason }, async () => {
  const key = "integration:basic:exists";
  assert.equal(await cacheService.exists(key), false);

  await cacheService.set(key, { a: 1 }, 30);
  assert.equal(await cacheService.exists(key), true);

  await cacheService.del(key);
  assert.equal(await cacheService.exists(key), false);
});

test("real redis: cacheService DELETE actually removes the key", { skip: describeSkipReason }, async () => {
  const key = "integration:basic:delete";
  await cacheService.set(key, { a: 1 }, 30);
  assert.deepEqual(await cacheService.get(key), { a: 1 });

  const removed = await cacheService.del(key);
  assert.equal(removed, true);
  assert.equal(await cacheService.get(key), null, "key must read back as a miss after delete");
});

test("real redis: TTL is set, positive, and decreases over time", { skip: describeSkipReason }, async () => {
  const key = "integration:ttl:basic";
  await cacheService.set(key, { a: 1 }, 5);

  const ttl1 = await cacheService.ttl(key);
  assert.ok(ttl1 > 0 && ttl1 <= 5, `expected TTL in (0,5], got ${ttl1}`);

  await new Promise((r) => setTimeout(r, 1200));
  const ttl2 = await cacheService.ttl(key);
  assert.ok(ttl2 < ttl1, `expected TTL to decrease, got ${ttl1} -> ${ttl2}`);

  await cacheService.del(key);
});

test("real redis: expiration — key disappears after its TTL elapses, becomes a MISS", { skip: describeSkipReason }, async () => {
  const key = "integration:ttl:expiration";
  await cacheService.set(key, { willExpire: true }, 1); // 1 second TTL

  assert.equal(await cacheService.exists(key), true);
  await new Promise((r) => setTimeout(r, 1500));

  assert.equal(await cacheService.exists(key), false);
  assert.equal(await cacheService.get(key), null, "expired key must read back as a cache miss, not stale data");
});

test("real redis: deleteByPattern (used for invalidation) removes every matching key via SCAN", { skip: describeSkipReason }, async () => {
  await cacheService.set("integration:pattern:list:a", [1], 30);
  await cacheService.set("integration:pattern:list:b", [2], 30);
  await cacheService.set("integration:pattern:other", [3], 30);

  const removed = await cacheService.deleteByPattern("integration:pattern:list:*");
  assert.equal(removed, 2);

  assert.equal(await cacheService.exists("integration:pattern:list:a"), false);
  assert.equal(await cacheService.exists("integration:pattern:list:b"), false);
  assert.equal(await cacheService.exists("integration:pattern:other"), true);

  await cacheService.del("integration:pattern:other");
});

// ------------------------------------------------------------------
// HTTP-level MISS -> populate -> HIT, through the real controllers,
// with only the Mongoose Model boundary stubbed (no live Mongo).
// ------------------------------------------------------------------

test("service cache: list endpoint — MISS queries Mongo + populates cache, then HIT skips Mongo entirely", { skip: describeSkipReason }, async (t) => {
  const fakeServices = [{ _id: "s1", name: "Deep Cleaning", isActive: true }];

  // Chainable query-builder stub matching Service.find(filter).populate().sort().lean()
  const queryStub = {
    populate() {
      return this;
    },
    sort() {
      return this;
    },
    lean() {
      return Promise.resolve(fakeServices);
    },
  };
  const findMock = t.mock.method(Service, "find", () => queryStub);

  // Make sure we're starting from a clean cache key for this exact query.
  const cacheKey = CacheKeys.serviceList({ search: undefined, category: undefined });
  await cacheService.del(cacheKey);

  const req1 = { query: {} };
  const res1 = fakeRes();
  await serviceController.listServices(req1, res1, fakeNext());

  assert.equal(findMock.mock.callCount(), 1, "expected a MISS to query Mongo (via Service.find) exactly once");
  assert.deepEqual(res1.body.services, fakeServices);

  // Confirm the entry actually landed in real Redis (not just the
  // controller's in-flight variable) before hitting the endpoint again.
  const cached = await cacheService.get(cacheKey);
  assert.deepEqual(cached, fakeServices);

  const req2 = { query: {} };
  const res2 = fakeRes();
  await serviceController.listServices(req2, res2, fakeNext());

  assert.equal(findMock.mock.callCount(), 1, "expected a HIT: Service.find must NOT be called again");
  assert.deepEqual(res2.body.services, fakeServices);

  await cacheService.del(cacheKey);
});

test("service cache: detail endpoint — MISS then HIT via Service.findById", { skip: describeSkipReason }, async (t) => {
  const serviceId = "6a8298ab00885143e32fd76e";
  const fakeService = { _id: serviceId, name: "Pipe Repair", isActive: true };
  const queryStub = {
    populate() {
      return this;
    },
    lean() {
      return Promise.resolve(fakeService);
    },
  };
  const findByIdMock = t.mock.method(Service, "findById", () => queryStub);

  const cacheKey = CacheKeys.serviceDetail(serviceId);
  await cacheService.del(cacheKey);

  const res1 = fakeRes();
  await serviceController.getServiceById({ params: { id: serviceId } }, res1, fakeNext());
  assert.equal(findByIdMock.mock.callCount(), 1);
  assert.deepEqual(res1.body.service, fakeService);

  const res2 = fakeRes();
  await serviceController.getServiceById({ params: { id: serviceId } }, res2, fakeNext());
  assert.equal(findByIdMock.mock.callCount(), 1, "expected HIT — findById must not run again");
  assert.deepEqual(res2.body.service, fakeService);

  await cacheService.del(cacheKey);
});

test("service cache: invalidation — status change clears list + detail cache, next request is a fresh MISS", { skip: describeSkipReason }, async (t) => {
  const serviceId = "6a8298ab00885143e32fd76f";
  const original = { _id: serviceId, name: "AC Service", isActive: true };
  const updated = { _id: serviceId, name: "AC Service", isActive: false };

  const listQueryStub = {
    populate() {
      return this;
    },
    sort() {
      return this;
    },
    lean() {
      return Promise.resolve([original]);
    },
  };
  const findMock = t.mock.method(Service, "find", () => listQueryStub);

  const listKey = CacheKeys.serviceList({ search: undefined, category: undefined });
  const detailKey = CacheKeys.serviceDetail(serviceId);
  await cacheService.del(listKey);
  await cacheService.del(detailKey);

  // 1. Populate the list cache (MISS -> Mongo -> cache).
  const listRes1 = fakeRes();
  await serviceController.listServices({ query: {} }, listRes1, fakeNext());
  assert.equal(findMock.mock.callCount(), 1);
  assert.deepEqual(listRes1.body.services, [original]);

  // 2. Confirm HIT before invalidation.
  const listRes2 = fakeRes();
  await serviceController.listServices({ query: {} }, listRes2, fakeNext());
  assert.equal(findMock.mock.callCount(), 1, "still a HIT before invalidation");

  // 3. Run the real setServiceStatus flow (mocking only Service.findById
  //    + the returned doc's .save()/.populate(), never the controller
  //    or service.service.js logic itself).
  const savedDoc = {
    ...original,
    isActive: true,
    save: t.mock.fn(async function () {
      this.isActive = false;
      return this;
    }),
    populate: t.mock.fn(async function () {
      return updated;
    }),
  };
  t.mock.method(Service, "findById", () => Promise.resolve(savedDoc));

  const statusRes = fakeRes();
  await serviceController.setServiceStatus(
    { params: { id: serviceId }, body: { isActive: false }, user: { _id: "admin1" } },
    statusRes,
    fakeNext(),
  );
  assert.equal(statusRes.statusCode, 200, JSON.stringify(statusRes.body));

  // 4. List cache must now be a genuine MISS again -> Mongo re-queried.
  t.mock.method(Service, "find", () => listQueryStub); // re-stub after findById swap above
  const listQueryStub2 = {
    populate() {
      return this;
    },
    sort() {
      return this;
    },
    lean() {
      return Promise.resolve([{ ...original, isActive: false }]);
    },
  };
  const findMock2 = t.mock.method(Service, "find", () => listQueryStub2);

  const listRes3 = fakeRes();
  await serviceController.listServices({ query: {} }, listRes3, fakeNext());
  assert.equal(findMock2.mock.callCount(), 1, "expected invalidation to force a fresh MISS/Mongo query");
  assert.deepEqual(listRes3.body.services, [{ ...original, isActive: false }]);

  await cacheService.del(listKey);
  await cacheService.del(detailKey);
});

test("category cache: list endpoint — MISS then HIT via Category.find", { skip: describeSkipReason }, async (t) => {
  const fakeCategories = [{ _id: "c1", name: "Home Cleaning", isActive: true }];
  const queryStub = {
    sort() {
      return this;
    },
    lean() {
      return Promise.resolve(fakeCategories);
    },
  };
  const findMock = t.mock.method(Category, "find", () => queryStub);

  const cacheKey = CacheKeys.categoryList({ search: undefined });
  await cacheService.del(cacheKey);

  const res1 = fakeRes();
  await categoryController.listCategories({ query: {} }, res1, fakeNext());
  assert.equal(findMock.mock.callCount(), 1);
  assert.deepEqual(res1.body.categories, fakeCategories);

  const res2 = fakeRes();
  await categoryController.listCategories({ query: {} }, res2, fakeNext());
  assert.equal(findMock.mock.callCount(), 1, "expected HIT — Category.find must not run again");

  await cacheService.del(cacheKey);
});

test("category cache: detail endpoint — MISS then HIT via Category.findById", { skip: describeSkipReason }, async (t) => {
  const categoryId = "6a8298ab00885143e32fd770";
  const fakeCategory = { _id: categoryId, name: "Appliance Repair", isActive: true };
  const findByIdMock = t.mock.method(Category, "findById", () => ({
    lean: () => Promise.resolve(fakeCategory),
  }));

  const cacheKey = CacheKeys.categoryDetail(categoryId);
  await cacheService.del(cacheKey);

  const res1 = fakeRes();
  await categoryController.getCategoryById({ params: { id: categoryId } }, res1, fakeNext());
  assert.equal(findByIdMock.mock.callCount(), 1);

  const res2 = fakeRes();
  await categoryController.getCategoryById({ params: { id: categoryId } }, res2, fakeNext());
  assert.equal(findByIdMock.mock.callCount(), 1, "expected HIT");

  await cacheService.del(cacheKey);
});

test("public worker cache: MISS then HIT via User.find, respects city+category in the key", { skip: describeSkipReason }, async (t) => {
  const fakeWorkers = [{ _id: "w1", name: "Ravi Kumar", workerProfile: { city: "Ghaziabad", categories: ["plumbing"] } }];
  const findMock = t.mock.method(User, "find", () => ({
    select: () => Promise.resolve(fakeWorkers),
  }));

  const cacheKey = CacheKeys.workersPublic({ city: "Ghaziabad", category: "plumbing" });
  await cacheService.del(cacheKey);

  const req = { query: { city: "Ghaziabad", category: "plumbing" } };
  const res1 = fakeRes();
  await workerController.listPublicWorkers(req, res1, fakeNext());
  assert.equal(findMock.mock.callCount(), 1);
  assert.deepEqual(res1.body.workers, fakeWorkers);

  const res2 = fakeRes();
  await workerController.listPublicWorkers(req, res2, fakeNext());
  assert.equal(findMock.mock.callCount(), 1, "expected HIT — User.find must not run again for the same city+category");

  // A different city/category must be a genuinely separate cache entry
  // (proves the key design in constants/cacheKeys.js doesn't collide).
  const otherReq = { query: { city: "Delhi", category: "plumbing" } };
  const res3 = fakeRes();
  await workerController.listPublicWorkers(otherReq, res3, fakeNext());
  assert.equal(findMock.mock.callCount(), 2, "different city must be a fresh MISS, not reuse the Ghaziabad entry");

  await cacheService.del(cacheKey);
  await cacheService.del(CacheKeys.workersPublic({ city: "Delhi", category: "plumbing" }));
});

test("redis failure fallback: cacheService degrades to miss/no-op without throwing when Redis is forcibly closed", { skip: describeSkipReason }, async () => {
  // Simulate Redis becoming unavailable mid-run without touching
  // REDIS_URL (that's covered by the unit tests) — close the real
  // connection this test suite has been using.
  await closeRedis();

  await assert.doesNotReject(() => cacheService.get("integration:after-close"));
  await assert.doesNotReject(() => cacheService.set("integration:after-close", { a: 1 }, 30));
  assert.equal(await cacheService.get("integration:after-close"), null);

  // Reconnect for any tests that might run after this one in the
  // same process (node:test runs a file's tests sequentially by
  // default within a single process here).
  getRedisClient();
  const deadline = Date.now() + 3000;
  while (!isRedisReady() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
  }
});

test("redis recovery: reconnecting after a forced close restores cache functionality without an app restart", { skip: describeSkipReason }, async () => {
  assert.equal(isRedisReady(), true, "expected the previous test's reconnect to have succeeded");

  const key = "integration:recovery:after-reconnect";
  const setOk = await cacheService.set(key, { recovered: true }, 30);
  assert.equal(setOk, true);
  assert.deepEqual(await cacheService.get(key), { recovered: true });

  await cacheService.del(key);
});

test.after(async () => {
  if (!skip) {
    await closeRedis();
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
});
