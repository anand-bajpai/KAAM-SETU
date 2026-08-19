import test from "node:test";
import assert from "node:assert/strict";
import { closeRedis } from "../../config/redis.js";
import * as cacheService from "../cacheService.js";

async function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

/**
 * Every test in this file exercises the "Redis unavailable" branch —
 * spec section 5's core requirement: cache failure/absence must
 * behave like a miss, never throw, never surface as a 500. This is
 * exactly the state a fresh boot with no REDIS_URL configured is in,
 * which is also the safest thing to assert on without a real Redis
 * server in the test environment (matches this project's existing
 * convention of not opening real DB connections in unit tests — see
 * config/__tests__/db.unit.test.js).
 */

test("cacheService.get: returns null (a cache miss) when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.get("services:list:_:_");
    assert.equal(result, null);
  });
});

test("cacheService.set: returns false (silently skips caching) when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.set("services:list:_:_", [{ id: 1 }], 60);
    assert.equal(result, false);
  });
});

test("cacheService.del: returns false when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.del("service:abc123");
    assert.equal(result, false);
  });
});

test("cacheService.deleteByPattern: returns 0 when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.deleteByPattern("services:list:*");
    assert.equal(result, 0);
  });
});

test("cacheService.exists: returns false when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.exists("service:abc123");
    assert.equal(result, false);
  });
});

test("cacheService.ttl: returns -2 (Redis's own 'missing key' convention) when Redis is unavailable", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    const result = await cacheService.ttl("service:abc123");
    assert.equal(result, -2);
  });
});

test("cacheService functions never throw even when Redis is unavailable, across the whole surface", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    await assert.doesNotReject(() => cacheService.get("x"));
    await assert.doesNotReject(() => cacheService.set("x", { a: 1 }, 30));
    await assert.doesNotReject(() => cacheService.del("x"));
    await assert.doesNotReject(() => cacheService.deleteByPattern("x:*"));
    await assert.doesNotReject(() => cacheService.exists("x"));
    await assert.doesNotReject(() => cacheService.ttl("x"));
  });
});
