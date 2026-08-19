import test from "node:test";
import assert from "node:assert/strict";
import { getCleanupQueue, closeCleanupQueue, scheduleCleanupJobs, CLEANUP_QUEUE_NAME } from "../cleanup.queue.js";
import { closeRedis } from "../../config/redis.js";

/**
 * ============================================================
 * CLEANUP QUEUE — PHASE 13B-2B
 * ============================================================
 * Only exercises the "Redis unavailable" path, same convention as
 * queues/__tests__/email.queue.unit.test.js and
 * queues/__tests__/notification.queue.unit.test.js — no real Redis
 * server is required for the default `npm test` run.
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

test("CLEANUP_QUEUE_NAME: is the stable queue name 'cleanup'", () => {
  assert.equal(CLEANUP_QUEUE_NAME, "cleanup");
});

test("getCleanupQueue: REDIS_URL unset -> returns null (queue disabled, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeCleanupQueue();
    await closeRedis();
    const queue = getCleanupQueue();
    assert.equal(queue, null);
  });
});

test("closeCleanupQueue: no-ops safely when the queue was never created", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeCleanupQueue();
    await assert.doesNotReject(closeCleanupQueue());
  });
});

test("scheduleCleanupJobs: REDIS_URL unset -> returns null, never throws", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeCleanupQueue();
    const result = await scheduleCleanupJobs();
    assert.equal(result, null);
  });
});
