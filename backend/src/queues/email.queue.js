import { Queue } from "bullmq";
import { createBullMQConnection } from "../config/redis.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * EMAIL QUEUE — PHASE 13B-1
 * ============================================================
 *
 * BullMQ Queue for background email delivery. Mirrors
 * config/redis.js#getRedisClient()'s "lazily-constructed singleton,
 * return null if unconfigured" shape — this module never throws just
 * because REDIS_URL isn't set, so the app can boot and serve traffic
 * exactly the same with or without Redis (spec section 4 of Phase
 * 13A, still true here): src/services/queueService.js falls back to
 * sending the email inline (via the worker's own handler function)
 * whenever this queue is unavailable.
 *
 * Nothing outside src/services/queueService.js and
 * src/workers/email.worker.js should import this module directly —
 * controllers go through queueService.queueEmail() only (spec
 * section 5: "controllers should not directly contain BullMQ
 * implementation details").
 * ============================================================
 */

export const EMAIL_QUEUE_NAME = "email";

let queue = null;
let hasLoggedUnavailable = false;

/**
 * Returns the shared email Queue, creating it on first call. Returns
 * null if REDIS_URL isn't set — same "unconfigured is not an error"
 * convention as getRedisClient().
 */
export function getEmailQueue() {
  if (queue) return queue;

  const connection = createBullMQConnection("email-queue");
  if (!connection) {
    if (!hasLoggedUnavailable) {
      logger.warn("REDIS_URL is not set — email queue disabled, emails will send inline.");
      hasLoggedUnavailable = true;
    }
    return null;
  }

  queue = new Queue(EMAIL_QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      // PHASE 13B-1 spec section 9/10: bounded retries with
      // exponential backoff, not infinite. 5s base, doubling each
      // attempt (5s, 10s, 20s) — enough to ride out a transient SMTP
      // provider hiccup without hammering it.
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      // Keep a bounded, inspectable trail rather than growing Redis
      // memory forever (spec section 10 — "failed-job retention
      // according to BullMQ capabilities"). Completed jobs carry no
      // debugging value once done; failed jobs are kept longer/more
      // of them since they're what a developer would actually go
      // looking for.
      removeOnComplete: { count: 500, age: 24 * 60 * 60 },
      removeOnFail: { count: 1000, age: 7 * 24 * 60 * 60 },
    },
  });

  queue.on("error", (error) => {
    logger.error("Email queue error", { error: error?.message });
  });

  return queue;
}

/**
 * Call once from server.js's graceful shutdown. No-ops safely if the
 * queue was never created (Redis never configured).
 */
export async function closeEmailQueue() {
  if (!queue) return;
  try {
    await queue.close();
    logger.info("Email queue closed");
  } catch (error) {
    logger.warn("Email queue close() failed during shutdown", { error: error?.message });
  } finally {
    queue = null;
  }
}

export default { getEmailQueue, closeEmailQueue, EMAIL_QUEUE_NAME };
