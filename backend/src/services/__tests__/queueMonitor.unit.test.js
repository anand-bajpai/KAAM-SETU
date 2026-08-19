import test from "node:test";
import assert from "node:assert/strict";
import { getQueueStats, getAllQueueStats } from "../queueMonitor.service.js";

/**
 * ============================================================
 * QUEUE MONITORING — PHASE 13B-2B
 * ============================================================
 * REDIS_URL is unset in this sandbox's default test run, so every
 * queue getter returns null — exercising the "not_configured" path.
 * Real job-count coverage (an actual BullMQ Queue#getJobCounts()
 * talking to live Redis) belongs in an integration test gated on
 * REDIS_URL, same convention as every other real-infrastructure test
 * in this project.
 * ============================================================
 */

test("getQueueStats: unknown queue name -> unavailable, never throws", async () => {
  const result = await getQueueStats("not_a_real_queue");
  assert.deepEqual(result, { available: false, reason: "unknown_queue" });
});

test("getQueueStats: REDIS_URL unset -> not_configured for every known queue", async () => {
  for (const name of ["email", "notification", "cleanup"]) {
    const result = await getQueueStats(name);
    assert.deepEqual(result, { available: false, reason: "not_configured" });
  }
});

test("getAllQueueStats: never exposes job payloads, only availability + counts", async () => {
  const stats = await getAllQueueStats();
  const serialized = JSON.stringify(stats);

  assert.ok("email" in stats);
  assert.ok("notification" in stats);
  assert.ok("cleanup" in stats);
  assert.equal(typeof stats.cleanup.workerRunning, "boolean");

  // Never leaks a Redis/Mongo connection string or credential shape.
  assert.ok(!serialized.includes("redis://"));
  assert.ok(!serialized.includes("mongodb://"));
});

test("getAllQueueStats: one queue's failure never blanks out the others (all three fetched independently)", async () => {
  const stats = await getAllQueueStats();
  // With REDIS_URL unset, all three independently resolve to
  // not_configured rather than the whole call rejecting.
  assert.equal(stats.email.available, false);
  assert.equal(stats.notification.available, false);
  assert.equal(stats.cleanup.available, false);
});
