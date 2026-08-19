import emailQueue from "../queues/email.queue.js";
import notificationQueue from "../queues/notification.queue.js";
import cleanupQueue from "../queues/cleanup.queue.js";
import { isCleanupWorkerRunning } from "../workers/cleanup.worker.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * QUEUE MONITORING — PHASE 13B-2B
 * ============================================================
 *
 * Read-only diagnostic layer over the three BullMQ queues (email,
 * notification, cleanup). Exposes ONLY job-count statistics
 * (waiting/active/completed/failed/delayed — spec section 12) —
 * NEVER a job's actual data/payload, and never any credential.
 *
 * Intended callers: src/controllers/dashboard.controller.js (behind
 * protect + authorize("admin") + requirePermission("view_dashboard") —
 * see routes/dashboard.routes.js) and src/controllers/healthController.js
 * (for the coarse healthy/unavailable/not_configured signal only —
 * never the counts themselves, which stay admin-only per spec
 * section 13/14).
 * ============================================================
 */

const QUEUE_GETTERS = Object.freeze({
  email: emailQueue.getEmailQueue,
  notification: notificationQueue.getNotificationQueue,
  cleanup: cleanupQueue.getCleanupQueue,
});

const JOB_COUNT_STATES = Object.freeze(["waiting", "active", "completed", "failed", "delayed"]);

/**
 * Returns job-count stats for a single named queue, or
 * `{ available: false }` if that queue isn't configured/reachable.
 * Never throws — a Redis hiccup mid-request degrades to "unavailable"
 * rather than a 500.
 */
export async function getQueueStats(name) {
  const getter = QUEUE_GETTERS[name];
  if (!getter) return { available: false, reason: "unknown_queue" };

  const queue = getter();
  if (!queue) return { available: false, reason: "not_configured" };

  try {
    const counts = await queue.getJobCounts(...JOB_COUNT_STATES);
    return { available: true, counts };
  } catch (error) {
    logger.warn("Queue monitor: failed to read job counts", { queue: name, error: error?.message });
    return { available: false, reason: "read_failed" };
  }
}

/**
 * Returns stats for every known queue, plus the cleanup worker's own
 * running/stopped state (spec section 15 — worker lifecycle
 * visibility). Never rejects — each queue is fetched independently so
 * one queue's failure never blanks out the others.
 */
export async function getAllQueueStats() {
  const [email, notification, cleanup] = await Promise.all([
    getQueueStats("email"),
    getQueueStats("notification"),
    getQueueStats("cleanup"),
  ]);

  return {
    email,
    notification,
    cleanup: { ...cleanup, workerRunning: isCleanupWorkerRunning() },
  };
}

export default { getQueueStats, getAllQueueStats };
