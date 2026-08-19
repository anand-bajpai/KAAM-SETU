import { Queue } from "bullmq";
import { createBullMQConnection } from "../config/redis.js";
import { CLEANUP_JOB_TYPES } from "../constants/cleanupJobs.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * CLEANUP QUEUE — PHASE 13B-2B
 * ============================================================
 *
 * BullMQ Queue for background maintenance work ONLY (spec section 3:
 * "must be used only for maintenance tasks"). Mirrors
 * src/queues/email.queue.js / src/queues/notification.queue.js's
 * shape exactly — lazily-constructed singleton, returns null if
 * REDIS_URL isn't set, same "unconfigured is not an error" convention
 * as every other optional-infrastructure module in this project.
 *
 * Unlike the email/notification queues, nothing in a request path
 * ever enqueues onto this queue — cleanup jobs are added ONLY by
 * scheduleCleanupJobs() below (a BullMQ job scheduler, not a
 * setInterval/setTimeout — spec section 11) or, in tests, directly.
 * There is deliberately no queueService.js-style "queueCleanup()"
 * helper reachable from a controller: spec section 13 forbids a
 * public/user-triggered queue-management endpoint, and section 10
 * forbids arbitrary payloads reaching the worker, so the safest shape
 * is simply "nothing outside this file and the scheduler can add a
 * job here at all."
 *
 * Nothing outside this file and src/workers/cleanup.worker.js should
 * import this module directly — same "controllers should not directly
 * contain BullMQ implementation details" convention as the other two
 * queues.
 * ============================================================
 */

export const CLEANUP_QUEUE_NAME = "cleanup";

// Stable BullMQ Job Scheduler id — used by upsertJobScheduler() below.
// A fixed id (rather than one generated per call) is what makes
// scheduling idempotent: BullMQ stores job schedulers in Redis keyed
// by this id, so calling scheduleCleanupJobs() from every API/worker
// process on boot UPSERTS the same schedule rather than creating a
// duplicate one per process (spec section 11 — "avoid creating
// duplicate schedulers when multiple worker processes are running").
const CLEANUP_SCHEDULER_ID = "cleanup:daily-maintenance";

// Default: once a day at 03:00 server time — low-traffic hours, well
// clear of the OTP/reset-token TTLs (minutes, not hours) it's cleaning
// up after. Overridable per deployment without a code change.
const DEFAULT_CLEANUP_CRON = "0 3 * * *";

let queue = null;
let hasLoggedUnavailable = false;

/**
 * Returns the shared cleanup Queue, creating it on first call. Returns
 * null if REDIS_URL isn't set — same "unconfigured is not an error"
 * convention as getEmailQueue()/getNotificationQueue().
 */
export function getCleanupQueue() {
  if (queue) return queue;

  const connection = createBullMQConnection("cleanup-queue");
  if (!connection) {
    if (!hasLoggedUnavailable) {
      logger.warn("REDIS_URL is not set — cleanup queue disabled, scheduled maintenance will not run.");
      hasLoggedUnavailable = true;
    }
    return null;
  }

  queue = new Queue(CLEANUP_QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      // Maintenance jobs are idempotent (re-running "clear expired
      // tokens" or "trim old jobs" twice is harmless), so a modest,
      // bounded retry is enough to ride out a transient Mongo/Redis
      // hiccup without hammering either — mirrors email.queue.js's
      // shape, longer base delay since there's no user-facing latency
      // riding on this queue at all.
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      // Bounded, inspectable trail — same rationale as the other two
      // queues. Low volume (at most a couple of jobs a day), so a
      // generous age window costs nothing.
      removeOnComplete: { count: 200, age: 30 * 24 * 60 * 60 },
      removeOnFail: { count: 200, age: 30 * 24 * 60 * 60 },
    },
  });

  queue.on("error", (error) => {
    logger.error("Cleanup queue error", { error: error?.message });
  });

  return queue;
}

/**
 * Registers (idempotently) the recurring maintenance schedule using
 * BullMQ's own Job Scheduler mechanism (spec section 11: "use the
 * BullMQ scheduling mechanism supported by the installed BullMQ
 * version" — NOT setInterval/setTimeout). Safe to call from every API
 * instance on boot: upsertJobScheduler() keys off CLEANUP_SCHEDULER_ID
 * in Redis, so repeated calls (multiple processes, or a process
 * restarting) update the same schedule rather than creating parallel
 * ones, and BullMQ itself guarantees only one job is produced per
 * scheduler tick regardless of how many Workers are consuming this
 * queue.
 *
 * No-ops (logs + returns null) if REDIS_URL isn't set — same
 * "unconfigured is not an error" convention as every other optional
 * piece of this queue. Never throws.
 *
 * CLEANUP_CRON (optional env var) overrides DEFAULT_CLEANUP_CRON,
 * standard 5-field cron syntax.
 */
export async function scheduleCleanupJobs() {
  const activeQueue = getCleanupQueue();
  if (!activeQueue) return null;

  const pattern = process.env.CLEANUP_CRON || DEFAULT_CLEANUP_CRON;

  try {
    await activeQueue.upsertJobScheduler(
      CLEANUP_SCHEDULER_ID,
      { pattern },
      {
        name: CLEANUP_JOB_TYPES.EXPIRED_AUTH_TOKENS,
        data: {},
        opts: {
          // A scheduled run doesn't need its own long retention trail
          // on top of the queue-wide defaultJobOptions above.
          removeOnComplete: true,
        },
      }
    );
    logger.info("Cleanup schedule registered", { pattern, schedulerId: CLEANUP_SCHEDULER_ID });
    return CLEANUP_SCHEDULER_ID;
  } catch (error) {
    // Never let a scheduling failure take down boot — cleanup is
    // additive maintenance, not a boot requirement (same posture as
    // every other queue in this project).
    logger.error("Failed to register cleanup schedule", { error: error?.message });
    return null;
  }
}

/**
 * Call once from server.js's graceful shutdown. No-ops safely if the
 * queue was never created (Redis never configured).
 */
export async function closeCleanupQueue() {
  if (!queue) return;
  try {
    await queue.close();
    logger.info("Cleanup queue closed");
  } catch (error) {
    logger.warn("Cleanup queue close() failed during shutdown", { error: error?.message });
  } finally {
    queue = null;
  }
}

export default { getCleanupQueue, scheduleCleanupJobs, closeCleanupQueue, CLEANUP_QUEUE_NAME };
