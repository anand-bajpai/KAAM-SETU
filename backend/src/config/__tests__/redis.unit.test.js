import test from "node:test";
import assert from "node:assert/strict";
import { scrubRedisUrl, getRedisClient, isRedisReady, closeRedis } from "../redis.js";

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

test("scrubRedisUrl: redacts a redis:// URL with embedded credentials", () => {
  const out = scrubRedisUrl("connection failed: redis://default:supersecret@cache.example.com:6379");
  assert.ok(!out.includes("supersecret"));
  assert.ok(out.includes("redis://[REDACTED]"));
});

test("scrubRedisUrl: redacts a rediss:// (TLS) URL the same way", () => {
  const out = scrubRedisUrl("rediss://default:pw123@cache.example.com:6380 timed out");
  assert.ok(!out.includes("pw123"));
  assert.ok(out.includes("redis://[REDACTED]"));
});

test("scrubRedisUrl: non-string input is returned unchanged (no throw)", () => {
  assert.equal(scrubRedisUrl(undefined), undefined);
  assert.equal(scrubRedisUrl(null), null);
  assert.equal(scrubRedisUrl(42), 42);
});

test("scrubRedisUrl: a message with no URL in it is a no-op", () => {
  assert.equal(scrubRedisUrl("connection timed out"), "connection timed out");
});

test("getRedisClient: REDIS_URL unset -> returns null (caching disabled, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis(); // ensure no client left over from a previous test
    const client = getRedisClient();
    assert.equal(client, null);
    assert.equal(isRedisReady(), false);
  });
});

test("isRedisReady: false before any successful connection", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    assert.equal(isRedisReady(), false);
  });
});

test("closeRedis: safe to call when no client was ever created", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeRedis();
    await assert.doesNotReject(() => closeRedis());
  });
});
