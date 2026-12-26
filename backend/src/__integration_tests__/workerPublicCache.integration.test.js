import "./support/useTestRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import workerRouter from "../routes/worker.routes.js";
import cacheService from "../services/cacheService.js";
import { getRedisClient, isRedisReady, closeRedis } from "../config/redis.js";
import { CacheKeys, TTL } from "../constants/cacheKeys.js";

/**
 * ============================================================
 * PUBLIC WORKER CACHE — privacy across deployment, real Redis
 * ============================================================
 * Before Phase 18, the public listing cached the raw worker documents under
 * "workers:public:<city>:<category>" for 30 s, so a cache hit replayed private
 * fields even after the query was fixed. The shape-changing deploy must never
 * serve an old-shape entry, even if invalidation fails (cacheService returns 0
 * on any Redis error instead of throwing).
 *
 * Requires MONGO_TEST_URI (dedicated test database) and REDIS_TEST_URL (local
 * test Redis). Skipped when either is unset.
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const REDIS_TEST = process.env.REDIS_TEST_URL;
const skip =
  !TEST_URI || !REDIS_TEST
    ? "MONGO_TEST_URI and REDIS_TEST_URL are required — skipping worker public cache tests"
    : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const SENTINEL_ADDRESS = "SENTINEL-CACHE-ADDR-3E7B1D92 Hidden Cache Lane";
const SENTINEL_REJECT = "SENTINEL-CACHE-REJECT-0F4C8A61";

// The exact key the previous code wrote for an unfiltered request. Written
// literally here so the test does not depend on the current builder.
const LEGACY_KEY = "workers:public:_:_";

let server;
let baseUrl;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function getPublicWorkers(query = "") {
  const res = await fetch(`${baseUrl}/workers/public${query}`);
  return { status: res.status, text: await res.text() };
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  // The cache skips writes until Redis reports ready. Do not race its handshake.
  getRedisClient();
  const deadline = Date.now() + 5000;
  while (!isRedisReady() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(isRedisReady(), "Test Redis did not become ready");
  await User.create({
    name: "Cache Public Worker",
    email: `cache-worker-${Date.now()}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "approved",
      isAvailable: true,
      address: SENTINEL_ADDRESS,
      rejectionReason: SENTINEL_REJECT,
    },
  });

  const app = express();
  app.use("/api/v1/workers", workerRouter);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  if (skip) return;
  try {
    await cacheService.deleteByPattern("workers:public*:*");
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.db.dropDatabase();
  } finally {
    await closeRedis();
    await mongoose.disconnect();
  }
});

test("cache: an entry written in the old shape is never served to a request", { skip }, async () => {
  // Simulate a pre-deploy cache entry holding private fields.
  await cacheService.deleteByPattern("workers:public*:*");
  await cacheService.set(
    LEGACY_KEY,
    [{ _id: "000000000000000000000001", name: "Stale", workerProfile: { address: SENTINEL_ADDRESS, rejectionReason: SENTINEL_REJECT } }],
    TTL.WORKERS_PUBLIC
  );

  const r = await getPublicWorkers();
  assert.equal(r.status, 200);
  assert.equal(r.text.includes(SENTINEL_ADDRESS), false, "stale pre-deploy entry was served with a private address");
  assert.equal(r.text.includes(SENTINEL_REJECT), false, "stale pre-deploy entry was served with a rejection reason");
});

test("cache: the entry written by current code contains no private field", { skip }, async () => {
  const key = CacheKeys.workersPublic({});
  const stored = await cacheService.get(key);
  assert.ok(stored, "the current listing must populate its cache entry");
  const text = JSON.stringify(stored);
  assert.equal(text.includes(SENTINEL_ADDRESS), false, "cached entry holds a private address");
  assert.equal(text.includes(SENTINEL_REJECT), false, "cached entry holds a rejection reason");
});

test("cache: cached entries expire within the public TTL", { skip }, async () => {
  const key = CacheKeys.workersPublic({});
  const remaining = await cacheService.ttl(key);
  assert.ok(remaining > 0 && remaining <= TTL.WORKERS_PUBLIC, `ttl ${remaining} outside (0, ${TTL.WORKERS_PUBLIC}]`);
});

test("cache: invalidation removes both legacy and current entries", { skip }, async () => {
  await cacheService.set(LEGACY_KEY, [{ stale: true }], TTL.WORKERS_PUBLIC);
  await getPublicWorkers("?city=Ghaziabad");
  await cacheService.deleteByPattern(CacheKeys.workersPublicPattern());
  assert.equal(await cacheService.exists(LEGACY_KEY), false, "legacy entry survived invalidation");
  assert.equal(await cacheService.exists(CacheKeys.workersPublic({ city: "Ghaziabad" })), false, "current entry survived invalidation");
});
