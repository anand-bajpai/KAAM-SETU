import test from "node:test";
import assert from "node:assert/strict";
import { getEmailQueue, closeEmailQueue, EMAIL_QUEUE_NAME } from "../email.queue.js";
import { closeRedis } from "../../config/redis.js";

/**
 * ============================================================
 * EMAIL QUEUE — PHASE 13B-1
 * ============================================================
 * Only exercises the "Redis unavailable" path, same convention as
 * services/__tests__/cacheService.unit.test.js and
 * config/__tests__/redis.unit.test.js — no real Redis server is
 * required for the default `npm test` run. Real-infrastructure
 * coverage (an actual BullMQ Queue talking to a live Redis) belongs
 * in src/__integration_tests__, gated on REDIS_URL, the same way
 * Phase 13A.5 did for the cache — not added in this phase since a
 * real Redis isn't available in this environment either.
 * ============================================================
 */

function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(original)) {
        if (original[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = original[key];
        }
      }
    });
}

test("EMAIL_QUEUE_NAME: is the stable queue name 'email'", () => {
  assert.equal(EMAIL_QUEUE_NAME, "email");
});

test("getEmailQueue: REDIS_URL unset -> returns null (queue disabled, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeEmailQueue();
    await closeRedis();
    const queue = getEmailQueue();
    assert.equal(queue, null);
  });
});

test("closeEmailQueue: no-ops safely when the queue was never created", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeEmailQueue();
    await assert.doesNotReject(closeEmailQueue());
  });
});
