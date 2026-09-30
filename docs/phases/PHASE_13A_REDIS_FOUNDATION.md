# PHASE 13A — REDIS FOUNDATION — FINAL REPORT

## 1. Redis client

**ioredis ^6.0.0** (spec-preferred choice; no existing Redis client was found in the
Phase-12 codebase, so no duplication risk). Added as a normal `dependency` in
`package.json`.

## 2. Redis connection status

`src/config/redis.js` — centralized, `REDIS_URL`-only configuration, mirroring the
existing `config/db.js` / `config/razorpay.js` conventions:

- **`REDIS_URL` unset** → `getRedisClient()` returns `null`. Every `cacheService` call
  becomes a no-op/miss. Verified live: app boots and serves traffic normally, only a
  one-time warning is logged.
- **`REDIS_URL` set but unreachable** → verified live against `redis://localhost:6399`
  (nothing listening): app still boots and serves traffic; ioredis retries in the
  background with bounded backoff (`min(attempt × 200ms, 5s)`); errors are logged at
  most once per 60s, never spammed.
- **`REDIS_URL` set and reachable** → not tested live in this environment (no Redis
  server reachable on the sandbox's allowed network domains), but the `ready`/`error`/
  `close` event wiring is standard ioredis usage and covered by the boot-sequence
  tests above for the failure paths.

Boot is **never blocked** on Redis (`connectRedis()` in `server.js` is fire-and-forget,
unlike the `await connectDB()` above it) and Redis is **never required** for the process
to start, per spec section 4.

## 3. Environment variables

Added to `.env.example` (this file didn't exist in the Phase-12 upload despite being
referenced by comments elsewhere — recreated it with every var the app already reads,
plus the new one):

```
REDIS_URL=
```

No credential value was ever written to `.env.example`, `render.yaml`, or any committed
file — `render.yaml`'s new `REDIS_URL` entry uses `sync: false` (Render prompts for the
real value in its dashboard/secret store), the same pattern already used for
`MONGO_URI`/`JWT_SECRET`/Razorpay/SMTP/Cloudinary.

## 4. Cache service

`src/services/cacheService.js` — the only place Redis commands are issued.
`get / set / del / deleteByPattern / exists / ttl`, all wrapped so **no function ever
throws**; a Redis failure at any point becomes a cache miss (`get` → `null`, `set` →
`false`, etc.), never a 500. `deleteByPattern` uses `SCAN` (via `scanStream`), never
`KEYS`, so pattern-based invalidation can't block the Redis event loop.

Key namespace: `kaamsetu:*`, defined in `src/constants/cacheKeys.js` (single source of
truth for every key shape + TTL, same convention as `constants/socketEvents.js`).

## 5. Cached endpoints

| Endpoint | Cache key | TTL |
|---|---|---|
| `GET /api/v1/services` | `services:list:<search>:<category>` | 60s |
| `GET /api/v1/services/:id` | `service:<id>` | 120s |
| `GET /api/v1/categories` | `categories:list:<search>` | 120s |
| `GET /api/v1/categories/:id` | `category:<id>` | 180s |
| `GET /api/v1/workers/public` | `workers:public:<city>:<category>` | 30s (availability changes often) |

**Deliberately deferred:** `GET /api/v1/workers/search` and `GET /api/v1/workers/match`
(geo-distance sort, pagination, multiple independent filters). A naive key-per-query-
combination cache here would have a poor hit rate and real risk of subtly wrong
distance/sort results if the key design missed a parameter — not something to rush in a
foundation phase. Left for a later phase with its own design pass, per the spirit of
spec section 12's "if appropriate."

No authenticated/private or financial data is cached anywhere (spec sections 11, 14, 15
followed exactly — payment status, commission, settlement, and booking state transitions
are untouched).

## 6. TTL strategy

Defined once in `constants/cacheKeys.js#TTL`. Every `cacheService.set()` call requires a
TTL argument (defaults to 60s if a caller ever omits it) — there is no code path that can
create a permanent cache entry.

## 7. Invalidation strategy

- Service/category **create, update, status-change** → `deleteByPattern("...:list:*")`
  (every filtered list variant, since one write can't be traced back to only the list
  keys it affects) **+** `del()` on that specific detail key.
- Worker **verification status change, availability toggle, profile update** (city/
  categories are part of the public cache's filter) → `deleteByPattern("workers:public:*")`.
- All invalidation is best-effort: if Redis is down, these are no-ops, and the TTLs above
  bound the maximum staleness regardless (30–180s).

## 8. Redis failure behavior

Verified live (see section 2): unreachable Redis → app boots, serves every route
normally, cache calls degrade to misses, errors logged at most once/minute. No cascading
failure, no 500s traced to Redis anywhere in this phase's manual testing.

## 9. Socket.IO scaling status

**Single instance** (current `render.yaml` — one Web Service, no horizontal scaling):
current in-memory Socket.IO setup is correct as-is, no adapter needed.
**Multiple instances** (if ever configured): would require `@socket.io/redis-adapter` on
top of the same ioredis client added here. Documented in `src/sockets/index.js` as an
explicit, undone migration trigger — **not implemented in this phase** per spec section
17/26.

## 10. Security status

- `REDIS_URL` is the only Redis config surface (no separate host/port/password env vars
  to accidentally leak).
- Never logged unredacted — `scrubRedisUrl()` (mirrors `db.js#scrubConnectionString`)
  strips any `redis://`/`rediss://` substring, including embedded credentials, from every
  log line before it's written.
- Not exposed in health responses — `/api/v1/health/ready` reports only
  `"healthy" | "unavailable" | "not_configured"`, never the URL or any connection detail.
- TLS: `rediss://` is supported out of the box (ioredis infers TLS from the URL scheme);
  documented in `.env.example`'s comment. No provider-specific TLS config was hardcoded,
  since the provider isn't chosen yet.

## 11. Rate limiting

Inspected `src/middleware/rateLimiters.js` and the global limiter in `server.js`: both
use `express-rate-limit`'s default **in-memory** store — correct for the current
single-instance deployment. **Not replaced** in this phase (spec section 16) — a comment
block now documents exactly when/why a Redis-backed store (`rate-limit-redis` on the same
ioredis client) would become necessary.

## 12. Tests

Added (all passing, 196/196 total suite, 0 failures):

- `src/config/__tests__/redis.unit.test.js` — URL redaction, `REDIS_URL` unset →
  `getRedisClient()` returns `null`, `isRedisReady()` false, `closeRedis()` safe to call
  with no client.
- `src/services/__tests__/cacheService.unit.test.js` — every function (`get/set/del/
  deleteByPattern/exists/ttl`) returns its documented "Redis unavailable" fallback value
  and never throws.
- `src/constants/__tests__/cacheKeys.unit.test.js` — key-builder correctness (distinct
  filters → distinct keys; normalized/missing filters collapse predictably, no cache
  fragmentation), pattern shapes, TTL values are positive and the constant object is
  frozen.

Not covered by automated tests in this environment: a real cache-hit/cache-miss/
expiration round trip against a live Redis server — this sandbox's network egress allow-
list (`npm`/`pip`/`github` registries only) doesn't include a Redis endpoint. The
degrade-to-miss path (the behavior spec section 5 cares about most) is fully covered;
the happy-path Redis command wiring itself is standard ioredis usage.

## 13. Performance observations

No live Redis instance was reachable in this sandbox, so no real hit-vs-miss timing
comparison could be captured this phase. Recorded instead, for the next phase to verify
against a real instance:

- **MongoDB-only path** (cache miss / Redis absent): identical latency to Phase-12
  behavior — confirmed by live-booting the app with no `REDIS_URL` and exercising
  `/api/v1/health/ready`, `/api/v1/services`, `/api/v1/categories` locally; no added
  overhead beyond the `cacheService.get()` call itself, which short-circuits to `null`
  in under a millisecond when `isRedisReady()` is false (no network round-trip attempted).
- **Expected cache-hit path**: one Redis `GET` (typically sub-millisecond to a few ms on
  a co-located managed Redis) replacing one Mongo query — should be a net latency win on
  `/api/v1/services`, `/api/v1/categories`, and `/api/v1/workers/public` specifically
  because those are simple find/filter queries with no aggregation.

## 14. Final status

**STATUS: REDIS CODE READY — INFRASTRUCTURE CONFIGURATION PENDING**

Everything in this phase (`config/redis.js`, `cacheService.js`, cache wiring in three
controllers, invalidation, health reporting, tests, docs) is complete and verified to
degrade safely with **no** `REDIS_URL` configured, and to keep degrading safely with an
**unreachable** `REDIS_URL`. What's pending is infrastructure only: a real managed Redis
instance has not been provisioned or connected in this environment (no Redis endpoint is
reachable from this sandbox), so the actual "cache hit" code path has not been exercised
against a live server. No core functionality (auth, bookings, payments, commission,
settlement, RBAC) was touched — confirmed by the full existing 196-test suite still
passing unchanged.

---

**Stopped here per spec section 26** — no Redis queues, BullMQ, background workers,
Socket.IO Redis adapter, distributed locks, or microservices were added.
