import { Worker } from "bullmq";
import { NOTIFICATION_QUEUE_NAME } from "../queues/notification.queue.js";
import { createBullMQConnection } from "../config/redis.js";
import { getIO } from "../sockets/index.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * NOTIFICATION WORKER — PHASE 13B-2A
 * ============================================================
 *
 * The ONLY place that turns a queued notification-emit job back into
 * an actual Socket.IO `io.to(room).emit(event, payload)` call. Does
 * NOT reimplement notification delivery — the Notification document
 * was already saved by services/notification.service.js#sendNotification
 * BEFORE this job was ever enqueued, so this worker's entire job is
 * the real-time nudge on top of that durable record.
 *
 * processNotificationJob() is exported as a plain function (not just
 * used internally by the Worker) so src/services/queueService.js can
 * call it directly as a same-process fallback when BullMQ/Redis is
 * unavailable — one implementation of "how to emit a notification",
 * reused whether the emit happens via a real queued job or inline.
 * Same pattern as workers/email.worker.js#processEmailJob.
 *
 * PAYLOAD (spec parity with email.worker.js's "authoritative data"
 * note): unlike the email worker, this job does NOT re-read anything
 * from MongoDB. The room/event/payload were already fully computed by
 * sendNotification() at enqueue time from data it just persisted —
 * there is nothing more authoritative to re-fetch, and doing so would
 * just be an extra Mongo round trip for a payload that's already a
 * verbatim mirror of the document that was just written. MongoDB
 * remains the source of truth for notification *existence*; this
 * worker only ever affects real-time *delivery*, never persistence.
 * ============================================================
 */

const CONCURRENCY = Number(process.env.NOTIFICATION_WORKER_CONCURRENCY) || 10;

/**
 * Processes one notification-emit job. Accepts anything shaped like
 * `{ id, name, data: { room, event, payload } }` — a real BullMQ Job,
 * or a plain object built by queueService's inline fallback.
 *
 * `ioInstance` defaults to the live getIO() singleton and is only ever
 * overridden in tests — the same effect as email.worker.js's default-
 * exported-object mocking technique, but suited to this file's
 * dependency being a single function (sockets/index.js#getIO) rather
 * than an object of methods: a second, test-only parameter avoids
 * reaching for an ESM-mocking loader just to stand in for it.
 *
 * A missing/unready Socket.IO instance and a failed emit are BOTH
 * treated as non-fatal (never thrown, never retried) — the
 * Notification document already exists in MongoDB either way, so the
 * recipient gets it on their next GET /notifications / reconnect even
 * if this specific live nudge never lands. This mirrors
 * notification.service.js's pre-existing "getIO() may be null... both
 * are fine, both are silently skipped" contract exactly; queuing the
 * emit does not change that contract, only where it's evaluated.
 */
export async function processNotificationJob(job, ioInstance = getIO()) {
  const { room, event, payload } = job?.data || {};

  if (!room || !event) {
    logger.error("Notification worker received a job missing room/event — skipping", { jobId: job?.id });
    return { skipped: true, reason: "invalid_job" };
  }

  if (!ioInstance) {
    logger.info("Notification worker: Socket.IO not ready — notification stays DB-only for now", {
      jobId: job?.id,
      event,
    });
    return { skipped: true, reason: "no_io" };
  }

  try {
    ioInstance.to(room).emit(event, payload);
    logger.info("Notification job emitted", { jobId: job?.id, event, room });
    return { emitted: true };
  } catch (error) {
    // Never rethrow: an emit failure isn't something a retry fixes
    // (see doc comment above), and the notification is already
    // durable in MongoDB regardless.
    logger.warn("Notification job emit failed — non-fatal, notification already persisted", {
      jobId: job?.id,
      event,
      error: error?.message,
    });
    return { skipped: true, reason: "emit_failed" };
  }
}

let worker = null;

/**
 * Creates (once) and returns the BullMQ Worker consuming the
 * notification queue. Returns null if Redis isn't configured — matches
 * every other "optional infrastructure" module in this project: an app
 * without REDIS_URL must still boot and serve traffic, just with
 * notification emits happening inline (queueService's fallback covers
 * that case).
 *
 * A failed job NEVER crashes this process — BullMQ itself catches
 * whatever processNotificationJob() throws (which, per the doc comment
 * above, should be never in practice) and turns it into a "failed" job
 * event; the listener below only logs it.
 */
export function createNotificationWorker() {
  if (worker) return worker;

  const connection = createBullMQConnection("notification-worker");
  if (!connection) {
    logger.warn("REDIS_URL is not set — notification worker not started.");
    return null;
  }

  // BullMQ passes its lock token as argument two, not a Socket.IO instance.
  worker = new Worker(NOTIFICATION_QUEUE_NAME, (job) => processNotificationJob(job), {
    connection,
    concurrency: CONCURRENCY,
  });

  worker.on("completed", (job) => {
    logger.info("Notification job marked completed", { jobId: job.id, event: job.name });
  });

  worker.on("failed", (job, error) => {
    logger.error("Notification job marked failed", {
      jobId: job?.id,
      event: job?.name,
      attemptsMade: job?.attemptsMade,
      error: error?.message,
    });
  });

  worker.on("error", (error) => {
    // Worker-level errors (e.g. lost Redis connection) — distinct from
    // individual job failures above. Logged, never thrown uncaught, so
    // this can never take down the HTTP process.
    logger.error("Notification worker error", { error: error?.message });
  });

  return worker;
}

/**
 * Call once from server.js's graceful shutdown. Waits for any
 * in-flight job to finish before closing the connection. No-ops safely
 * if the worker was never started.
 */
export async function closeNotificationWorker() {
  if (!worker) return;
  try {
    await worker.close();
    logger.info("Notification worker closed");
  } catch (error) {
    logger.warn("Notification worker close() failed during shutdown", { error: error?.message });
  } finally {
    worker = null;
  }
}

export default { createNotificationWorker, closeNotificationWorker, processNotificationJob };
