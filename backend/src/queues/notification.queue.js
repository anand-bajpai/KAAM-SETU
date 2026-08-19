import { Queue } from "bullmq";
import { createBullMQConnection } from "../config/redis.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * NOTIFICATION QUEUE — PHASE 13B-2A
 * ============================================================
 *
 * BullMQ Queue for the real-time "live nudge" half of a
 * notification. Mirrors src/queues/email.queue.js's shape exactly
 * (lazily-constructed singleton, returns null if REDIS_URL isn't
 * set) — same convention as every other optional-infrastructure
 * module in this project: the app must boot and serve traffic
 * identically with or without Redis.
 *
 * IMPORTANT — this queue does NOT persist notifications. MongoDB
 * remains the sole source of truth for that (see models/Notification.js
 * and services/notification.service.js#sendNotification, which always
 * writes the Notification document synchronously, BEFORE ever touching
 * this queue). A job on this queue only carries the already-computed
 * Socket.IO room/event/payload for src/workers/notification.worker.js
 * to emit — if this queue/worker is ever unavailable, the notification
 * is not lost, only the real-time nudge is delayed until the recipient
 * next polls GET /notifications (identical to what happened before this
 * phase, when the emit was synchronous and best-effort inline).
 *
 * Nothing outside src/services/queueService.js and
 * src/workers/notification.worker.js should import this module
 * directly — controllers/services go through
 * services/notification.service.js#sendNotification only, same
 * "controllers should not directly contain BullMQ implementation
 * details" convention as the email queue.
 * ============================================================
 */

export const NOTIFICATION_QUEUE_NAME = "notification";

let queue = null;
let hasLoggedUnavailable = false;

/**
 * Returns the shared notification Queue, creating it on first call.
 * Returns null if REDIS_URL isn't set — same "unconfigured is not an
 * error" convention as getEmailQueue()/getRedisClient().
 */
export function getNotificationQueue() {
  if (queue) return queue;

  const connection = createBullMQConnection("notification-queue");
  if (!connection) {
    if (!hasLoggedUnavailable) {
      logger.warn("REDIS_URL is not set — notification queue disabled, real-time emits happen inline.");
      hasLoggedUnavailable = true;
    }
    return null;
  }

  queue = new Queue(NOTIFICATION_QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      // Unlike the email queue's 5s base (email leaves this process to
      // an external SMTP provider), this job only does an in-process
      // Socket.IO room emit — a short, fast base is enough to ride out
      // a momentary hiccup without holding up delivery of a live nudge
      // whose value drops the longer it's delayed.
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      // Bounded, inspectable trail — same rationale as email.queue.js.
      // Kept shorter than email's since a completed/failed emit job has
      // no compliance-relevant content (no PII beyond what's already in
      // the Notification document itself) and far higher volume.
      removeOnComplete: { count: 1000, age: 24 * 60 * 60 },
      removeOnFail: { count: 5000, age: 24 * 60 * 60 },
    },
  });

  queue.on("error", (error) => {
    logger.error("Notification queue error", { error: error?.message });
  });

  return queue;
}

/**
 * Call once from server.js's graceful shutdown. No-ops safely if the
 * queue was never created (Redis never configured).
 */
export async function closeNotificationQueue() {
  if (!queue) return;
  try {
    await queue.close();
    logger.info("Notification queue closed");
  } catch (error) {
    logger.warn("Notification queue close() failed during shutdown", { error: error?.message });
  } finally {
    queue = null;
  }
}

export default { getNotificationQueue, closeNotificationQueue, NOTIFICATION_QUEUE_NAME };
