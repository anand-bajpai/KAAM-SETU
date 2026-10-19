// Imported as the default object (same mockability rationale as the
// email.worker.js import below) so unit tests can stand in a fake
// queue for getEmailQueue() without touching Redis.
import emailQueue from "../queues/email.queue.js";
// Imported as the default object so unit tests can mock
// processEmailJob without an ESM-mocking loader — see
// email.worker.js's own import comment for why.
import emailWorker from "../workers/email.worker.js";
// Same mockability rationale as the two imports above — see
// notification.queue.js / notification.worker.js's own default-export
// comments (PHASE 13B-2A).
import notificationQueue from "../queues/notification.queue.js";
import notificationWorker from "../workers/notification.worker.js";
import { EMAIL_JOB_TYPE_VALUES } from "../constants/emailJobs.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * QUEUE SERVICE — PHASE 13B-1
 * ============================================================
 *
 * The ONLY place a controller talks to when it wants a background
 * email sent — mirrors services/cacheService.js's role as the "thin
 * caller, one real implementation" boundary already used throughout
 * this project (spec section 5: "controllers should not directly
 * contain BullMQ implementation details"). Nothing outside this file
 * (and src/queues/email.queue.js / src/workers/email.worker.js
 * themselves) should import bullmq directly.
 *
 * queueEmail() NEVER throws and NEVER blocks on email delivery:
 *   - Redis/BullMQ configured & reachable -> adds a job (a fast Redis
 *     write) and returns; the worker sends the email later.
 *   - Redis/BullMQ unavailable, or the enqueue call itself fails ->
 *     falls back to calling the exact same job handler
 *     (processEmailJob, from email.worker.js) inline, but
 *     FIRE-AND-FORGET (not awaited) so a slow/broken mail provider
 *     still can't add latency to the HTTP response — matching this
 *     phase's top-level requirement even when Redis isn't there to
 *     help. This is the same "app must behave correctly with or
 *     without Redis" contract Phase 13A established for the cache.
 * ============================================================
 */

/**
 * Deterministic job IDs are only meaningful when the caller supplies
 * a `secretHash` (the already-computed one-way hash of the raw OTP /
 * reset token — see models/User.js#otpHash / passwordResetTokenHash)
 * alongside `userId`. That makes duplicate ENQUEUE calls for the
 * *exact same* secret collapse into one BullMQ job (spec section 11 —
 * "avoid accidental duplicate emails"), while still letting
 * legitimate repeat events (a resent OTP, a second forgot-password
 * request) get their own id, since each has a different hash. Job
 * types without a secretHash get a BullMQ-generated unique id — no
 * dedup, which is correct for anything that doesn't have a natural
 * "same event twice" case to guard against.
 */
// BullMQ rejects custom job ids that contain ":" ("Custom Id cannot contain :"),
// which silently pushed every email and notification onto the inline fallback.
// Ids use "-" separators, and toSafeJobId() guarantees no ":" can ever reach BullMQ.
function toSafeJobId(value) {
  return String(value).replace(/:/g, "-");
}

function buildJobId(type, payload) {
  const { userId, secretHash } = payload || {};
  if (!userId || !secretHash) return undefined;
  return toSafeJobId(`email-${type}-${userId}-${String(secretHash).slice(0, 16)}`);
}

/**
 * Queues (or, if queue infrastructure is unavailable, best-effort
 * inline-sends) an email job.
 *
 * @param {string} type - one of EMAIL_JOB_TYPES (constants/emailJobs.js)
 * @param {object} payload - minimal data the worker needs (IDs +
 *   the one-time secret that can't be re-derived from Mongo — see
 *   email.worker.js's doc comment). Never include passwords, JWTs,
 *   full user documents, or any credential.
 * @param {object} [options] - passed through to BullMQ's queue.add()
 *   (e.g. { attempts, backoff }) to override the queue's defaults for
 *   this one job. Rarely needed — the queue's defaultJobOptions
 *   already cover the common case.
 */
export async function queueEmail(type, payload, options = {}) {
  if (!EMAIL_JOB_TYPE_VALUES.includes(type)) {
    logger.error("queueEmail called with an unsupported email type — ignoring", { type });
    return { queued: false, reason: "unknown_type" };
  }

  const jobId = options.jobId || buildJobId(type, payload);
  const queue = emailQueue.getEmailQueue();

  if (queue) {
    try {
      const job = await queue.add(type, payload, { ...options, jobId });
      logger.info("Email job added to queue", { type, jobId: job.id });
      return { queued: true, jobId: job.id };
    } catch (error) {
      logger.error("Failed to add email job to queue — falling back to inline send", {
        type,
        error: error.message,
      });
      // fall through to the inline fallback below
    }
  }

  // Fire-and-forget: deliberately NOT awaited. See doc comment above —
  // this path exists so a missing/broken queue degrades to "best
  // effort, same as before this phase" rather than either blocking
  // the request or losing the email entirely.
  emailWorker.processEmailJob({ id: jobId || "inline", name: type, data: payload }).catch((error) => {
    logger.error("Inline email fallback failed", { type, error: error.message });
  });

  return { queued: false, reason: "inline_fallback" };
}

/**
 * ============================================================
 * PHASE 13B-2A — notification real-time emit
 * ============================================================
 *
 * Queues (or, if queue infrastructure is unavailable, best-effort
 * inline-emits) the Socket.IO "live nudge" half of a notification.
 * NEVER throws and NEVER blocks the caller on delivery — same
 * contract as queueEmail() above, and the same reason: the
 * Notification document has already been saved to MongoDB by
 * services/notification.service.js#sendNotification by the time this
 * is called, so nothing here can lose a notification, only delay its
 * real-time delivery.
 *
 * @param {object} args
 * @param {string} [args.notificationId] - the just-created Notification
 *   document's _id (as a string). Used to build a stable jobId so a
 *   duplicate enqueue for the exact same notification collapses into
 *   one BullMQ job, mirroring queueEmail()'s secretHash-based dedup.
 * @param {string} args.room - the Socket.IO room to emit to (already
 *   resolved by the caller — see constants/socketEvents.js#ROOMS).
 * @param {string} args.event - the Socket.IO event name (see
 *   constants/socketEvents.js#SOCKET_EVENTS).
 * @param {object} args.payload - the exact object to emit — already
 *   fully built by the caller from the persisted Notification document.
 */
export async function queueNotificationEmit({ notificationId, room, event, payload }) {
  const jobId = notificationId ? toSafeJobId(`notification-${notificationId}`) : undefined;
  const queue = notificationQueue.getNotificationQueue();

  if (queue) {
    try {
      const job = await queue.add(event, { room, event, payload }, { jobId });
      logger.info("Notification emit job added to queue", { event, jobId: job.id });
      return { queued: true, jobId: job.id };
    } catch (error) {
      logger.error("Failed to add notification job to queue — falling back to inline emit", {
        event,
        error: error.message,
      });
      // fall through to the inline fallback below
    }
  }

  // Fire-and-forget: deliberately NOT awaited — same rationale as
  // queueEmail()'s inline fallback, so a missing/broken queue degrades
  // to "emit inline, same as before this phase" rather than adding
  // latency to the HTTP response.
  notificationWorker
    .processNotificationJob({ id: jobId || "inline", name: event, data: { room, event, payload } })
    .catch((error) => {
      logger.error("Inline notification emit fallback failed", { event, error: error.message });
    });

  return { queued: false, reason: "inline_fallback" };
}

export default { queueEmail, queueNotificationEmit };
