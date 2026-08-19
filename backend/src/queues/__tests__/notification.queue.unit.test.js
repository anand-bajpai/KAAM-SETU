import test from "node:test";
import assert from "node:assert/strict";
import { getNotificationQueue, closeNotificationQueue, NOTIFICATION_QUEUE_NAME } from "../notification.queue.js";
import { closeRedis } from "../../config/redis.js";

/**
 * ============================================================
 * NOTIFICATION QUEUE — PHASE 13B-2A
 * ============================================================
 * Only exercises the "Redis unavailable" path, same convention as
 * queues/__tests__/email.queue.unit.test.js — no real Redis server is
 * required for the default `npm test` run. Real-infrastructure
 * coverage (an actual BullMQ Queue talking to a live Redis) belongs in
 * src/__integration_tests__, gated on REDIS_URL.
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

test("NOTIFICATION_QUEUE_NAME: is the stable queue name 'notification'", () => {
  assert.equal(NOTIFICATION_QUEUE_NAME, "notification");
});

test("getNotificationQueue: REDIS_URL unset -> returns null (queue disabled, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeNotificationQueue();
    await closeRedis();
    const queue = getNotificationQueue();
    assert.equal(queue, null);
  });
});

test("closeNotificationQueue: no-ops safely when the queue was never created", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeNotificationQueue();
    await assert.doesNotReject(closeNotificationQueue());
  });
});
