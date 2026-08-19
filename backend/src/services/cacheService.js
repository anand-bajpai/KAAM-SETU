import { getRedisClient, isRedisReady } from "../config/redis.js";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * CACHE SERVICE — PHASE 13A
 * ============================================================
 *
 * The ONLY place Redis-specific code (key commands, JSON
 * serialization, SCAN-based pattern deletion) lives. Controllers and
 * other services call this module's functions and never touch
 * ioredis directly — same "thin caller, one real implementation"
 * convention this project already uses for auditLogger.js and
 * withTransaction.js.
 *
 * GRACEFUL DEGRADATION (spec section 5)
 * --------------------------------------
 * Every exported function is safe to call unconditionally, whether or
 * not Redis is configured/reachable:
 *   - get()    returns null on any failure (treated as a cache miss)
 *   - set()    returns false on any failure (silently skips caching)
 *   - del()/deleteByPattern() return false/0 on any failure
 *   - exists() returns false, ttl() returns -2 (ioredis's own
 *     "key does not exist" convention) on any failure
 * None of these ever throw. A caller does:
 *
 *   const cached = await cacheService.get(key);
 *   if (cached) return res.json(cached);
 *   const fresh = await computeFromMongo();
 *   await cacheService.set(key, fresh, 60);
 *   return res.json(fresh);
 *
 * and that code is correct whether Redis is fully healthy, fully
 * absent, or flapping mid-request — MongoDB is still called and the
 * response is still correct either way (spec section 5's "cache
 * failure should normally result in cache miss, not 500").
 * ============================================================
 */

const KEY_PREFIX = "kaamsetu:";

function prefixed(key) {
  return key.startsWith(KEY_PREFIX) ? key : `${KEY_PREFIX}${key}`;
}

/**
 * Get a cached value. Returns the parsed JSON value, or null if the
 * key is missing, Redis is unavailable, or the stored value can't be
 * parsed (a corrupt/foreign entry is treated as a miss, not a crash).
 */
export async function get(key) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return null;

  try {
    const raw = await client.get(prefixed(key));
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      logger.warn("Cache value failed to parse — treating as a miss", { key: prefixed(key) });
      return null;
    }
  } catch (error) {
    logger.warn("Cache get failed — falling back to source of truth", { key: prefixed(key), error: error?.message });
    return null;
  }
}

/**
 * Set a cached value. `ttlSeconds` is REQUIRED — spec section 10:
 * "Every cache entry must have a TTL. Never create permanent cache
 * entries for application data." Callers that somehow omit/pass a
 * non-positive TTL get a short safe default rather than an unbounded
 * key, so a coding mistake elsewhere can never accidentally create a
 * permanent cache entry.
 */
const DEFAULT_TTL_SECONDS = 60;

export async function set(key, value, ttlSeconds = DEFAULT_TTL_SECONDS) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return false;

  const ttl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.floor(ttlSeconds) : DEFAULT_TTL_SECONDS;

  try {
    await client.set(prefixed(key), JSON.stringify(value), "EX", ttl);
    return true;
  } catch (error) {
    logger.warn("Cache set failed — continuing without caching this entry", {
      key: prefixed(key),
      error: error?.message,
    });
    return false;
  }
}

/** Delete a single key. Returns true if a key was actually removed. */
export async function del(key) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return false;

  try {
    const removed = await client.del(prefixed(key));
    return removed > 0;
  } catch (error) {
    logger.warn("Cache delete failed", { key: prefixed(key), error: error?.message });
    return false;
  }
}

/**
 * Delete every key matching a namespaced glob pattern, e.g.
 * "workers:*" or "services:list:*". Uses SCAN (not KEYS) so this
 * never blocks the Redis event loop even with a large keyspace —
 * required for invalidation patterns like "every cached
 * services-list page, regardless of query params" (spec section 8:
 * "deleteByPattern if actually required" — needed here for exactly
 * that case). Returns the number of keys removed.
 */
export async function deleteByPattern(pattern) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return 0;

  const fullPattern = prefixed(pattern);
  let removed = 0;

  try {
    const stream = client.scanStream({ match: fullPattern, count: 100 });
    const keysToDelete = [];

    await new Promise((resolve, reject) => {
      stream.on("data", (keys) => {
        if (keys.length) keysToDelete.push(...keys);
      });
      stream.on("end", resolve);
      stream.on("error", reject);
    });

    if (keysToDelete.length) {
      removed = await client.del(...keysToDelete);
    }
    return removed;
  } catch (error) {
    logger.warn("Cache pattern delete failed", { pattern: fullPattern, error: error?.message });
    return 0;
  }
}

/** Whether a key currently exists. False (not thrown) if Redis is down. */
export async function exists(key) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return false;

  try {
    const count = await client.exists(prefixed(key));
    return count > 0;
  } catch (error) {
    logger.warn("Cache exists check failed", { key: prefixed(key), error: error?.message });
    return false;
  }
}

/**
 * Remaining TTL in seconds. Mirrors ioredis/Redis's own TTL
 * conventions on failure: -2 means "treat as not present" (same
 * value Redis itself returns for a missing key), so callers don't
 * need a separate error branch.
 */
export async function ttl(key) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return -2;

  try {
    return await client.ttl(prefixed(key));
  } catch (error) {
    logger.warn("Cache ttl check failed", { key: prefixed(key), error: error?.message });
    return -2;
  }
}

export default { get, set, del, deleteByPattern, exists, ttl };
