import test from "node:test";
import assert from "node:assert/strict";
import {
  processCleanupJob,
  createCleanupWorker,
  closeCleanupWorker,
  isCleanupWorkerRunning,
} from "../cleanup.worker.js";
import User from "../../models/User.js";
import { CLEANUP_JOB_TYPES } from "../../constants/cleanupJobs.js";

/**
 * ============================================================
 * CLEANUP WORKER — PHASE 13B-2B
 * ============================================================
 * Exercises processCleanupJob() directly — the same function BullMQ's
 * Worker calls for a real job — with only the MongoDB boundary
 * (User.updateMany) mocked, same technique as
 * workers/__tests__/email.worker.unit.test.js uses for User.findById.
 * No real Redis/BullMQ Worker is started in this file (see
 * createCleanupWorker()'s "no REDIS_URL" test below).
 *
 * REDIS_URL is unset in this sandbox's default test run (same as
 * every other queue/worker unit test in this project), so the
 * cleanup:queue-jobs handler's three target queues all report
 * "not_configured" — that IS the behavior under test for that job
 * type: unavailable queues are skipped individually, never thrown.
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

test("processCleanupJob: unknown job type is skipped, never throws, never retried", async () => {
  // Mirrors email.worker.js#processEmailJob's convention exactly: an
  // unknown type can never succeed no matter how many retries BullMQ
  // gives it, so this must resolve (job marked COMPLETE) rather than
  // reject (which would instead burn through the queue's configured
  // attempts/backoff before ever reaching a terminal state).
  const result = await processCleanupJob({ id: "j1", name: "cleanup:not_a_real_type", data: {} });
  assert.deepEqual(result, { skipped: true, reason: "unknown_type" });
});

test("processCleanupJob: cleanup:expired-records clears expired OTP fields, leaves unexpired ones alone", async (t) => {
  const calls = [];
  t.mock.method(User, "updateMany", async (filter, update) => {
    calls.push({ filter, update });
    return { modifiedCount: calls.length === 1 ? 3 : 1 };
  });

  const result = await processCleanupJob({
    id: "j2",
    name: CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS,
    data: {},
  });

  assert.deepEqual(result, { expiredOtpCleared: 3, expiredResetTokensCleared: 1 });
  assert.equal(calls.length, 2, "must issue exactly two separate updateMany calls (otp, then reset token)");

  // First call: only otpExpires-based filter, only otp-related fields unset.
  assert.ok("otpExpires" in calls[0].filter);
  assert.deepEqual(Object.keys(calls[0].update.$set).sort(), ["otpAttempts", "otpExpires", "otpHash", "otpPurpose"]);

  // Second call: only passwordResetExpires-based filter, only reset-token fields unset.
  assert.ok("passwordResetExpires" in calls[1].filter);
  assert.deepEqual(Object.keys(calls[1].update.$set).sort(), ["passwordResetExpires", "passwordResetTokenHash"]);
});

test("processCleanupJob: cleanup:expired-records never touches unrelated User fields or other collections", async (t) => {
  t.mock.method(User, "updateMany", async (filter, update) => {
    // The filter must ONLY ever reference the two known expiry fields —
    // never role, isActive, email, or any other field (spec section 7).
    const filterKeys = Object.keys(filter);
    assert.ok(
      filterKeys.every((k) => k === "otpExpires" || k === "passwordResetExpires"),
      `unexpected filter key(s): ${filterKeys.join(", ")}`
    );
    return { modifiedCount: 0 };
  });

  await processCleanupJob({ id: "j3", name: CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS, data: {} });
});

test("processCleanupJob: cleanup:expired-records transient DB failure is re-thrown so BullMQ can retry", async (t) => {
  t.mock.method(User, "updateMany", async () => {
    throw new Error("Mongo connection reset");
  });

  await assert.rejects(
    processCleanupJob({ id: "j4", name: CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS, data: {} }),
    /Mongo connection reset/
  );
});

test("processCleanupJob: cleanup:queue-jobs with no Redis configured -> each queue reports unavailable, never throws", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    const result = await processCleanupJob({
      id: "j5",
      name: CLEANUP_JOB_TYPES.QUEUE_JOBS,
      data: {},
    });

    assert.deepEqual(result, {
      email: { skipped: true, reason: "queue_unavailable" },
      notification: { skipped: true, reason: "queue_unavailable" },
      cleanup: { skipped: true, reason: "queue_unavailable" },
    });
  });
});

test("processCleanupJob: cleanup:queue-jobs silently drops any unrecognized queue name from the payload", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    const result = await processCleanupJob({
      id: "j6",
      name: CLEANUP_JOB_TYPES.QUEUE_JOBS,
      data: { queues: ["email", "users", "payments"] }, // "users"/"payments" must never be honored
    });

    assert.deepEqual(Object.keys(result), ["email"]);
  });
});

test("createCleanupWorker: REDIS_URL unset -> returns null (worker not started, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeCleanupWorker();
    const worker = createCleanupWorker();
    assert.equal(worker, null);
    assert.equal(isCleanupWorkerRunning(), false);
  });
});

test("closeCleanupWorker: no-ops safely when the worker was never started", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeCleanupWorker();
    await assert.doesNotReject(closeCleanupWorker());
  });
});
