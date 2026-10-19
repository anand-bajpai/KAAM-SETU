/**
 * Imported FIRST by the database-level integration suites (scope, lifecycle
 * races, OTP cap, payment guard). Those suites verify MongoDB behaviour, so
 * they must not depend on Redis being reachable.
 *
 * With REDIS_URL unset, notification and queue code takes its documented
 * inline fallback, so no BullMQ or Redis connection is opened. When REDIS_URL
 * was set, fire-and-forget notifications could recreate a queue connection
 * after teardown and keep the test process alive. This module runs before any
 * other import in these suites because ES module imports evaluate in order.
 * The Redis suite (redisRealInfra.integration.test.js) is not affected: it
 * runs in its own process and still reads REDIS_URL.
 */
delete process.env.REDIS_URL;
