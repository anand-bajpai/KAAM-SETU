import mongoose from "mongoose";
import { isRedisReady, getRedisClient } from "../config/redis.js";
import emailQueue from "../queues/email.queue.js";
import notificationQueue from "../queues/notification.queue.js";
import cleanupQueue from "../queues/cleanup.queue.js";
import { getSocketAdapterStatus } from "../sockets/index.js";

/**
 * ============================================================
 * HEALTH / READINESS — PHASE 10D-1
 * ============================================================
 *
 * Two distinct checks, standard convention for orchestrators
 * (Docker/k8s/PM2/uptime monitors):
 *
 *   GET /api/v1/health        — "is the process alive at all?"
 *                                Never touches the database. Always
 *                                200 as long as the Node process can
 *                                respond to HTTP at all — this is
 *                                what a liveness probe should hit.
 *
 *   GET /api/v1/health/ready  — "can this instance actually serve
 *                                real requests right now?" Checks
 *                                the Mongoose connection state. 200
 *                                when connected, 503 otherwise — what
 *                                a readiness probe / load balancer
 *                                health check should hit before
 *                                routing traffic to this instance.
 *
 * Neither endpoint requires auth (an orchestrator has no JWT to send)
 * and neither ever returns connection strings, env vars, or any other
 * server-internal detail — only a boolean-ish status.
 *
 * server.js already exposes a legacy GET /health (outside /api/v1)
 * for backwards compatibility with anything already pointed at it;
 * this module is the canonical, versioned home for both checks going
 * forward.
 * ============================================================
 */

const MONGOOSE_STATES = Object.freeze({
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
});

export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}

/**
 * PHASE 13A — Redis status is reported alongside MongoDB's here
 * purely as diagnostic/dependency information (spec section 7:
 * "add Redis status to internal health/readiness checks... if the
 * existing health architecture supports dependency status" — it
 * does, via the `database` field this endpoint already had).
 *
 * Deliberately NEVER factored into `isReady`/the 200-vs-503 status
 * code or the overall `success`/`status` fields: Redis is a cache
 * layer only (spec section 5 — MongoDB is the source of truth, the
 * app must keep serving traffic with Redis down), so an orchestrator
 * health-check probe must never hold traffic back from an instance
 * whose database is fine but whose cache happens to be unavailable.
 * Only the connection state is reported — never REDIS_URL or any
 * credential that might be embedded in it.
 */
function getRedisStatus() {
  if (!process.env.REDIS_URL) return "not_configured";
  getRedisClient(); // ensure a connection attempt has been made at least once
  return isRedisReady() ? "healthy" : "unavailable";
}

/**
 * PHASE 13B-2B — coarse BullMQ availability signal, alongside Redis's
 * own status above. Deliberately reports only a rolled-up
 * healthy/degraded/not_configured string — NEVER job counts or any
 * job data (those stay admin-only, see
 * services/queueMonitor.service.js + the /admin/queues route) — and,
 * like Redis, is NEVER factored into the 200-vs-503 status code:
 * background email/notification delivery is additive infrastructure
 * (both have an inline fallback — see queueService.js), so a
 * temporarily unavailable queue must never hold traffic back from an
 * instance whose database is otherwise fine (spec section 14: "do not
 * incorrectly mark the entire application unavailable just because an
 * optional notification/cleanup worker has a temporary issue").
 *
 * "healthy" requires Redis itself to be ready (queues share Redis)
 * AND every configured queue to have constructed successfully;
 * "not_configured" mirrors getRedisStatus()'s own convention for when
 * REDIS_URL isn't set at all; anything else is "degraded".
 */
function getQueuesStatus() {
  if (!process.env.REDIS_URL) return "not_configured";
  if (!isRedisReady()) return "degraded";

  const queues = [emailQueue.getEmailQueue(), notificationQueue.getNotificationQueue(), cleanupQueue.getCleanupQueue()];
  return queues.every(Boolean) ? "healthy" : "degraded";
}

/**
 * PHASE 13C-1 — Socket.IO Redis adapter status, alongside redis/queues
 * above. Same convention: "not_configured" when REDIS_URL is unset
 * (single-instance mode, adapter intentionally not used — see
 * src/sockets/index.js), otherwise "connected"/"disconnected" from
 * the adapter's own pub/sub connection state.
 *
 * Deliberately NEVER factored into the 200-vs-503 status code, for
 * the exact same reason as Redis/queues: a single-instance deployment
 * (this project's current render.yaml) doesn't need the adapter at
 * all, and even on multiple instances, a temporarily degraded adapter
 * means "cross-instance real-time delivery is degraded", not "this
 * instance can't serve HTTP traffic" — the two are independent.
 */
function getSocketAdapterHealthStatus() {
  return getSocketAdapterStatus();
}

export function getReadiness(req, res) {
  const dbState = mongoose.connection.readyState;
  const dbStatus = MONGOOSE_STATES[dbState] || "unknown";
  const isReady = dbState === 1;

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    status: isReady ? "ready" : "not_ready",
    database: dbStatus,
    redis: getRedisStatus(),
    queues: getQueuesStatus(),
    socketAdapter: getSocketAdapterHealthStatus(),
    timestamp: new Date().toISOString(),
  });
}

export default { getHealth, getReadiness };
