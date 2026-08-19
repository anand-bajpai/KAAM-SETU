import Redis from "ioredis";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * REDIS CONNECTION — PHASE 13A
 * ============================================================
 *
 * Same module convention as config/db.js/config/razorpay.js — a
 * single source of truth other files read from. Mirrors
 * config/razorpay.js's "lazily-constructed, return null if
 * unconfigured" shape rather than config/db.js's
 * "exit(1) if missing" shape, because Redis is deliberately NOT
 * required for the app to run (spec section 4/5 — MongoDB remains
 * the source of truth; a missing/unavailable Redis must degrade to
 * "cache disabled", never to a boot failure or a 500).
 *
 * Configuration comes ONLY from REDIS_URL (spec section 3) — no
 * host/port/password ever hardcoded here or read as separate env
 * vars, so there is exactly one place a real deployment sets the
 * credential (the platform's secret store, same as MONGO_URI/
 * JWT_SECRET), and exactly one place it could ever leak from if
 * mishandled — which this file never logs (see scrubRedisUrl below,
 * mirroring config/db.js#scrubConnectionString).
 * ============================================================
 */

let client = null;
let hasLoggedUnavailable = false;

const REDIS_URI_PATTERN = /redis(s)?:\/\/[^\s"']+/gi;

/**
 * Strips any embedded redis:// / rediss:// URL (which may itself
 * contain a password) from an arbitrary string before it is logged.
 * Safe to call on any string, including ones with no URL in them.
 */
export function scrubRedisUrl(message) {
  if (typeof message !== "string") return message;
  return message.replace(REDIS_URI_PATTERN, "redis://[REDACTED]");
}

/**
 * True once the client has successfully connected and hasn't since
 * been told the connection is down. Every call site (cacheService,
 * healthController) should check this rather than assuming
 * getRedisClient() returning a non-null object means "usable right
 * now" — ioredis's client object exists immediately even mid-retry.
 */
let isReady = false;

export function isRedisReady() {
  return isReady;
}

/**
 * Returns the shared ioredis client, creating it on first call.
 * Returns null if REDIS_URL isn't set at all — callers (cacheService)
 * treat that identically to "temporarily unavailable": every cache
 * operation becomes a no-op/miss rather than throwing, so a
 * cache-only deployment with Redis never configured behaves exactly
 * like one where Redis is down (spec section 5).
 */
export function getRedisClient() {
  if (client) return client;

  const url = process.env.REDIS_URL;
  if (!url) {
    if (!hasLoggedUnavailable) {
      logger.warn("REDIS_URL is not set — caching disabled, MongoDB remains the source of truth.");
      hasLoggedUnavailable = true;
    }
    return null;
  }

  client = new Redis(url, {
    // Bounded exponential backoff (max 5s) rather than ioredis's
    // unbounded default growth — a long-broken Redis should keep
    // retrying quietly forever, not less and less often.
    retryStrategy(attempt) {
      return Math.min(attempt * 200, 5000);
    },
    // Never let a slow/unreachable Redis hold up a request that
    // doesn't strictly need it — cacheService wraps every call with
    // its own error handling anyway, but this keeps a single hung
    // command from blocking far longer than a cache lookup should.
    commandTimeout: 3000,
    // Reconnect automatically; do not throw on startup if Redis is
    // down yet — this project must be able to boot with Redis
    // temporarily unavailable (spec section 4).
    lazyConnect: false,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });

  client.on("connect", () => {
    logger.info("Redis connecting");
  });

  client.on("ready", () => {
    isReady = true;
    logger.info("Redis connected");
  });

  client.on("close", () => {
    if (isReady) {
      logger.warn("Redis connection closed — caching temporarily disabled");
    }
    isReady = false;
  });

  // ioredis re-emits "error" on every failed reconnect attempt — cap
  // how often we actually write a log line so a long Redis outage
  // doesn't spam stdout/stderr once per retry (spec section 19).
  let lastErrorLoggedAt = 0;
  const ERROR_LOG_INTERVAL_MS = 60_000;
  client.on("error", (error) => {
    isReady = false;
    const now = Date.now();
    if (now - lastErrorLoggedAt > ERROR_LOG_INTERVAL_MS) {
      lastErrorLoggedAt = now;
      logger.error("Redis connection error — caching temporarily disabled", {
        error: scrubRedisUrl(error?.message),
      });
    }
  });

  return client;
}

/**
 * Call once from server.js on boot, mirroring connectDB()'s call
 * site — but unlike connectDB(), never exits the process. Redis is
 * infrastructure for caching only; a missing/unreachable Redis must
 * never prevent the API from starting or serving traffic (spec
 * section 4/5).
 */
export function connectRedis() {
  getRedisClient();
}

/**
 * Call once from server.js's graceful shutdown, alongside
 * mongoose.connection.close(). No-ops safely if Redis was never
 * configured/connected.
 */
export async function closeRedis() {
  if (!client) return;
  try {
    await client.quit();
    logger.info("Redis connection closed");
  } catch (error) {
    // quit() can reject if the connection is already down — force-close
    // rather than leaving a half-open handle during shutdown.
    client.disconnect();
    logger.warn("Redis quit() failed during shutdown — force disconnected", {
      error: scrubRedisUrl(error?.message),
    });
  } finally {
    client = null;
    isReady = false;
  }
}

/**
 * ============================================================
 * BULLMQ CONNECTIONS — PHASE 13B-1
 * ============================================================
 *
 * BullMQ needs its own dedicated ioredis connection(s), separate from
 * the shared client above that cacheService.js uses — NOT a second
 * Redis configuration source (still exactly one place REDIS_URL is
 * read from), just a second *connection object* to the same Redis,
 * because BullMQ's requirements are incompatible with the cache
 * client's settings:
 *
 *   - The cache client sets `maxRetriesPerRequest: 1` and
 *     `enableOfflineQueue: false` (spec section 5 above — a cache
 *     lookup must fail fast into a miss, never queue up or hang).
 *     BullMQ's Worker issues blocking commands (BRPOPLPUSH/BZPOPMIN)
 *     and explicitly requires `maxRetriesPerRequest: null` on any
 *     connection it uses — see
 *     https://docs.bullmq.io/guide/going-to-production — passing the
 *     cache client in would make BullMQ throw at startup.
 *   - Sharing one connection between the cache's fire-and-forget
 *     command style and BullMQ's blocking/streaming command style is
 *     also not recommended by BullMQ even when the options happen to
 *     match, since a slow blocking command on one queue could stall
 *     unrelated cache traffic.
 *
 * Every call still funnels through this file (the same "one source
 * of truth" convention as getRedisClient()), and reads the exact same
 * REDIS_URL — so there remains exactly one env var, one place it's
 * read, and one place it could ever be logged from.
 *
 * Returns null if REDIS_URL isn't set, same convention as
 * getRedisClient() — callers (src/queues/email.queue.js) must treat
 * that as "queue infrastructure unavailable" and degrade rather than
 * throw, exactly like cacheService does for a missing cache.
 */
export function createBullMQConnection(label = "bullmq") {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  const connection = new Redis(url, {
    // BullMQ requirement (blocking commands must never give up and
    // return an error mid-poll) — see doc comment above.
    maxRetriesPerRequest: null,
    // Same bounded backoff as the cache client — a long Redis outage
    // should keep retrying quietly, not exit or spam.
    retryStrategy(attempt) {
      return Math.min(attempt * 200, 5000);
    },
    lazyConnect: false,
  });

  // Same "cap how often we actually write a log line" guard as the
  // cache client's error handler above (spec section 19) — ioredis
  // re-emits "error" on every failed reconnect attempt.
  let lastErrorLoggedAt = 0;
  const ERROR_LOG_INTERVAL_MS = 60_000;
  connection.on("error", (error) => {
    const now = Date.now();
    if (now - lastErrorLoggedAt > ERROR_LOG_INTERVAL_MS) {
      lastErrorLoggedAt = now;
      logger.error(`Redis connection error (${label})`, {
        error: scrubRedisUrl(error?.message),
      });
    }
  });

  return connection;
}

/**
 * ============================================================
 * SOCKET.IO REDIS ADAPTER CONNECTIONS — PHASE 13C-1
 * ============================================================
 *
 * @socket.io/redis-adapter needs a dedicated PUBLISHER + SUBSCRIBER
 * pair of ioredis connections — NOT the shared cache client above and
 * NOT a BullMQ connection. Three separate reasons, mirroring the
 * BullMQ doc comment above:
 *
 *   - The subscriber connection spends most of its life in Redis
 *     SUBSCRIBE mode. A connection in that mode can ONLY run
 *     pub/sub commands until it unsubscribes — issuing a normal
 *     command (GET/SET/etc.) on it throws. So it can never be the
 *     same connection cacheService or BullMQ use for ordinary
 *     commands.
 *   - The cache client's `enableOfflineQueue: false` /
 *     `maxRetriesPerRequest: 1` settings (spec section 5 — fail a
 *     cache lookup fast into a miss) are wrong for a pub/sub
 *     connection, which instead needs to keep retrying quietly and
 *     resubscribe on reconnect — same "different requirements,
 *     different connection" reasoning as BullMQ above.
 *   - The official adapter docs (https://github.com/socketio/socket.io-redis-adapter)
 *     explicitly call for a pubClient + a subClient, created via
 *     `pubClient.duplicate()` — so this mirrors upstream guidance
 *     directly rather than inventing a different shape.
 *
 * Still exactly one source of truth for the credential: reads the
 * same REDIS_URL as getRedisClient()/createBullMQConnection() above,
 * nothing hardcoded, nothing logged.
 *
 * Returns null if REDIS_URL isn't set — src/sockets/index.js must
 * treat that as "single-instance mode, no adapter" and keep running
 * exactly as it did before this phase (spec section 4/21 — Redis
 * adapter is optional for a single instance, required only for
 * multiple).
 */
export function createSocketAdapterConnections() {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  const commonOptions = {
    // Same bounded backoff as every other connection this file
    // creates — a long Redis outage should keep retrying quietly,
    // never exit or spam (spec section 13 — reconnect behavior comes
    // from the Redis client's own supported mechanism, no custom
    // reconnect loop).
    retryStrategy(attempt) {
      return Math.min(attempt * 200, 5000);
    },
    // Pub/sub connections must queue and retry rather than fail fast
    // — unlike the cache client, there is no "fall through to Mongo"
    // equivalent for a dropped adapter broadcast, so let ioredis keep
    // trying to reconnect indefinitely instead of giving up after one
    // attempt.
    maxRetriesPerRequest: null,
    lazyConnect: false,
  };

  const pubClient = new Redis(url, { ...commonOptions });
  // Per the official adapter's own guidance: the subscriber is a
  // *duplicate* of the publisher (same connection options, fresh
  // TCP connection) rather than a second independently-configured
  // client — keeps the two connections' settings from ever drifting
  // apart.
  const subClient = pubClient.duplicate();

  const label = (name) => `socketio-adapter-${name}`;
  for (const [name, conn] of [["pub", pubClient], ["sub", subClient]]) {
    let lastErrorLoggedAt = 0;
    const ERROR_LOG_INTERVAL_MS = 60_000;
    conn.on("error", (error) => {
      const now = Date.now();
      if (now - lastErrorLoggedAt > ERROR_LOG_INTERVAL_MS) {
        lastErrorLoggedAt = now;
        logger.error(`Redis connection error (${label(name)})`, {
          error: scrubRedisUrl(error?.message),
        });
      }
    });
  }

  return { pubClient, subClient };
}

/**
 * Best-effort close for the pair returned by
 * createSocketAdapterConnections() — called from src/sockets/index.js's
 * shutdown helper, itself called from server.js's graceful shutdown.
 * No-ops safely if passed null/undefined (adapter was never
 * configured/started).
 */
export async function closeSocketAdapterConnections(connections) {
  if (!connections) return;
  const { pubClient, subClient } = connections;
  for (const conn of [subClient, pubClient]) {
    if (!conn) continue;
    try {
      await conn.quit();
    } catch (error) {
      conn.disconnect();
      logger.warn("Socket.IO adapter Redis quit() failed during shutdown — force disconnected", {
        error: scrubRedisUrl(error?.message),
      });
    }
  }
}

export default getRedisClient;
