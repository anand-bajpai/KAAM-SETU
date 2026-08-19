import { Worker } from "bullmq";
import { CLEANUP_QUEUE_NAME, getCleanupQueue } from "../queues/cleanup.queue.js";
import { getEmailQueue } from "../queues/email.queue.js";
import { getNotificationQueue } from "../queues/notification.queue.js";
import { createBullMQConnection } from "../config/redis.js";
import { CLEANUP_JOB_TYPES } from "../constants/cleanupJobs.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * CLEANUP WORKER — PHASE 13B-2B
 * ============================================================
 *
 * The ONLY place a queued maintenance job turns into an actual
 * database/queue operation. Every operation below is HARD-CODED —
 * there is no code path anywhere in this file that accepts a
 * collection name, a Mongo operator, or a filter from the job
 * payload (spec section 10/29: "never allow payloads such as
 * { collection: 'users', operation: 'deleteMany', filter: {} }" —
 * this worker has no such generic execution path to abuse at all).
 *
 * SAFE CLEANUP POLICY (spec sections 5-7, verified by inspecting
 * every model in src/models before writing this file — see the
 * PHASE_13B2B report):
 *
 *   - The ONLY genuinely temporary/disposable fields anywhere in the
 *     schema set are models/User.js's otp / passwordReset fields —
 *     each already carries its own explicit expiry
 *     (otpExpires/passwordResetExpires). There is no separate
 *     "PasswordResetToken"/"Session"/"TempUpload" collection in this
 *     project to clean.
 *   - No model has a TTL index or any other explicit retention
 *     policy today (Notification included — spec section 7: "do NOT
 *     create one" if none exists).
 *   - This worker therefore NEVER touches: users (beyond unsetting
 *     already-expired auth-secret fields on the SAME user document —
 *     never deleting a user), workers, admins, bookings, payments,
 *     commissions, settlements, reviews, complaints, notifications,
 *     or audit logs. Nothing in HANDLERS below can reach any of
 *     those collections.
 *
 * A single cleanup failure NEVER crashes this process (spec section
 * 4/15) — same "BullMQ catches whatever the handler throws, the
 * `failed` listener only logs it" contract as email.worker.js /
 * notification.worker.js.
 * ============================================================
 */

const CONCURRENCY = Number(process.env.CLEANUP_WORKER_CONCURRENCY) || 1;

/**
 * cleanup:expired-records — clears already-expired, already-useless
 * otp / passwordReset fields on models/User.js. Only ever UNSETS
 * fields on documents whose OWN expiry has already passed; never
 * deletes a User document, never touches any other field.
 *
 * Two separate updateMany() calls (not one combined filter) so an
 * expired OTP never clears a still-valid, unrelated password-reset
 * token on the same user, and vice versa.
 */
async function handleExpiredAuthTokensJob() {
  const now = new Date();

  const otpResult = await User.updateMany(
    { otpExpires: { $ne: null, $lt: now } },
    { $set: { otpHash: null, otpExpires: null, otpPurpose: null, otpAttempts: 0 } }
  );

  const resetResult = await User.updateMany(
    { passwordResetExpires: { $ne: null, $lt: now } },
    { $set: { passwordResetTokenHash: null, passwordResetExpires: null } }
  );

  return {
    expiredOtpCleared: otpResult.modifiedCount || 0,
    expiredResetTokensCleared: resetResult.modifiedCount || 0,
  };
}

// Hard-coded allow-list of queues this worker is permitted to trim —
// deliberately NOT derived from any job payload (spec section 10).
const TRIMMABLE_QUEUES = Object.freeze({
  email: getEmailQueue,
  notification: getNotificationQueue,
  cleanup: getCleanupQueue,
});

// Only ever trims terminal, already-finished job states ("completed"
// and "failed", passed explicitly to Queue#clean() below). Waiting,
// active, and delayed jobs are never touched (spec section 8: "do not
// interfere with jobs currently being processed").
const COMPLETED_JOB_GRACE_MS = 24 * 60 * 60 * 1000; // 1 day
const FAILED_JOB_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const TRIM_BATCH_LIMIT = 1000;

/**
 * cleanup:queue-jobs — trims old completed/failed jobs off the
 * email/notification/cleanup queues via BullMQ's own Queue#clean(),
 * as an explicit, bounded safety net on top of the
 * removeOnComplete/removeOnFail retention already configured on each
 * queue (spec section 8: "use BullMQ-supported mechanisms for
 * completed/failed job retention").
 *
 * `data.queues`, if provided, is validated against TRIMMABLE_QUEUES'
 * hard-coded key set and any unrecognized name is silently dropped —
 * never passed through to Queue#clean() or any Mongo/Redis call
 * (spec section 10). Defaults to all three known queues.
 */
async function handleQueueJobsCleanupJob(data) {
  const requested = Array.isArray(data?.queues) ? data.queues : Object.keys(TRIMMABLE_QUEUES);
  const targets = requested.filter((name) => Object.prototype.hasOwnProperty.call(TRIMMABLE_QUEUES, name));

  const results = {};

  for (const name of targets) {
    const targetQueue = TRIMMABLE_QUEUES[name]();
    if (!targetQueue) {
      results[name] = { skipped: true, reason: "queue_unavailable" };
      continue;
    }

    try {
      const completedRemoved = await targetQueue.clean(COMPLETED_JOB_GRACE_MS, TRIM_BATCH_LIMIT, "completed");
      const failedRemoved = await targetQueue.clean(FAILED_JOB_GRACE_MS, TRIM_BATCH_LIMIT, "failed");
      results[name] = {
        completedRemoved: completedRemoved.length,
        failedRemoved: failedRemoved.length,
      };
    } catch (error) {
      // One queue failing to trim must not abort the others — log and
      // move on, same "isolated failure, never fatal" posture as the
      // rest of this worker.
      logger.warn("Cleanup: failed to trim jobs for one queue — continuing with the rest", {
        queue: name,
        error: error?.message,
      });
      results[name] = { skipped: true, reason: "trim_failed" };
    }
  }

  return results;
}

const HANDLERS = {
  [CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS]: handleExpiredAuthTokensJob,
  [CLEANUP_JOB_TYPES.QUEUE_JOBS]: handleQueueJobsCleanupJob,
};

/**
 * Processes one cleanup job. Accepts anything shaped like `{ name,
 * data }` — a real BullMQ Job, or a plain object in tests.
 *
 * Unknown job types are rejected outright — never executed, and
 * (spec section 9: "reject unknown cleanup job types safely" / spec
 * section 4: "a single cleanup failure must NOT crash the worker
 * process") never retried either: like
 * email.worker.js#PermanentEmailJobError, an unknown type can never
 * succeed no matter how many times BullMQ retries it, so this
 * returns a `{ skipped, reason }` result (job marked COMPLETE, not
 * failed) instead of throwing — throwing here would instead burn
 * through the queue's configured attempts/backoff pointlessly before
 * ever reaching a terminal state.
 */
export async function processCleanupJob(job) {
  const { name, data } = job;
  const handler = HANDLERS[name];

  if (!handler) {
    logger.error("Cleanup worker received unknown job type — skipping, not retrying", { type: name });
    return { skipped: true, reason: "unknown_type" };
  }

  logger.info("Cleanup job started", { type: name, jobId: job.id });

  try {
    const result = await handler(data);
    logger.info("Cleanup job completed", { type: name, jobId: job.id, result });
    return result;
  } catch (error) {
    // Transient failure (Mongo hiccup, Redis hiccup). Re-throw so
    // BullMQ marks the job failed and applies attempts/backoff —
    // never swallowed, so a real problem stays visible.
    logger.warn("Cleanup job failed — will retry if attempts remain", {
      type: name,
      jobId: job.id,
      error: error.message,
    });
    throw error;
  }
}

let worker = null;

/**
 * Creates (once) and returns the BullMQ Worker consuming the cleanup
 * queue. Returns null if Redis isn't configured — matches every other
 * "optional infrastructure" module in this project: an app without
 * REDIS_URL must still boot and serve traffic, just without scheduled
 * maintenance (there is no inline fallback for cleanup — unlike email/
 * notification, nothing in a request path depends on it running).
 *
 * A single failed job NEVER crashes this process (spec section 4/15) —
 * BullMQ itself catches whatever processCleanupJob() throws and turns
 * it into a "failed" job event; the listener below only logs it.
 */
export function createCleanupWorker() {
  if (worker) return worker;

  const connection = createBullMQConnection("cleanup-worker");
  if (!connection) {
    logger.warn("REDIS_URL is not set — cleanup worker not started.");
    return null;
  }

  worker = new Worker(CLEANUP_QUEUE_NAME, processCleanupJob, {
    connection,
    concurrency: CONCURRENCY,
  });

  worker.on("completed", (job) => {
    logger.info("Cleanup job marked completed", { jobId: job.id, type: job.name });
  });

  worker.on("failed", (job, error) => {
    logger.error("Cleanup job marked failed", {
      jobId: job?.id,
      type: job?.name,
      attemptsMade: job?.attemptsMade,
      error: error?.message,
    });
  });

  worker.on("error", (error) => {
    // Worker-level errors (e.g. lost Redis connection) — distinct
    // from individual job failures above. Logged, never thrown
    // uncaught, so this can never take down the HTTP process.
    logger.error("Cleanup worker error", { error: error?.message });
  });

  logger.info("Cleanup worker started", { concurrency: CONCURRENCY });

  return worker;
}

/**
 * Reports whether the cleanup worker is currently running, WITHOUT
 * exposing the underlying BullMQ Worker instance itself — used only
 * by diagnostic/monitoring code (spec section 15: "track startup/
 * shutdown safely").
 */
export function isCleanupWorkerRunning() {
  return worker !== null;
}

/**
 * Call once from server.js's graceful shutdown. Waits for any
 * in-flight job to finish (BullMQ's own close() behavior) before
 * closing the connection. No-ops safely if the worker was never
 * started.
 */
export async function closeCleanupWorker() {
  if (!worker) return;
  try {
    await worker.close();
    logger.info("Cleanup worker stopped");
  } catch (error) {
    logger.warn("Cleanup worker close() failed during shutdown", { error: error?.message });
  } finally {
    worker = null;
  }
}

export default {
  createCleanupWorker,
  closeCleanupWorker,
  processCleanupJob,
  isCleanupWorkerRunning,
};
