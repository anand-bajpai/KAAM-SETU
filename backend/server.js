import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";

import mongoose from "mongoose";

import connectDB from "./src/config/db.js";
import { connectRedis, closeRedis } from "./src/config/redis.js";
import { createEmailWorker, closeEmailWorker } from "./src/workers/email.worker.js";
import { closeEmailQueue } from "./src/queues/email.queue.js";
import { createNotificationWorker, closeNotificationWorker } from "./src/workers/notification.worker.js";
import { closeNotificationQueue } from "./src/queues/notification.queue.js";
import { createCleanupWorker, closeCleanupWorker } from "./src/workers/cleanup.worker.js";
import { scheduleCleanupJobs, closeCleanupQueue } from "./src/queues/cleanup.queue.js";
import { assertSecurityEnv, assertDatabaseEnv } from "./src/config/env.js";
import apiRoutes from "./src/routes/index.js";
import { notFound, errorHandler } from "./src/middleware/errorHandler.js";
import { sanitizeMongoQuery, preventParameterPollution } from "./src/middleware/security.js";
import { requestId } from "./src/middleware/requestId.js";
import { requestLogger } from "./src/middleware/requestLogger.js";
import logger from "./src/utils/logger.js";
import { resolveTrustProxy } from "./src/config/trustProxy.js";
import { initSocket, getIO, closeSocketAdapter } from "./src/sockets/index.js";

// PHASE 10A — validate security-critical env vars (JWT_SECRET) BEFORE
// the app is constructed or the HTTP server starts accepting
// connections. Exits the process in production if misconfigured
// rather than booting into a state where every authenticated request
// would silently fail (or, worse, could ever fall back to an insecure
// default) — see src/config/env.js for the full rationale.
assertSecurityEnv();

// PHASE 10E-2 — same gate, for MONGO_URI. A missing database URI in
// production must refuse to start rather than boot into a state where
// the API accepts traffic with no working database underneath it —
// see src/config/env.js#assertDatabaseEnv for the full rationale.
// Development/test are unaffected: config/db.js#connectDB() still
// warns and continues without a DB connection there, exactly as
// before this phase.
assertDatabaseEnv();

const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

// PHASE 10A — CORS_ORIGIN supports one or more comma-separated origins
// (e.g. "https://app.kaamsetu.in,https://admin.kaamsetu.in"), for
// deployments that need more than the single CLIENT_URL this project
// started with. CLIENT_URL alone still works exactly as before — it's
// the fallback when CORS_ORIGIN isn't set — so no existing .env needs
// to change. Never falls back to "*": with `credentials: true` below
// (required for the Bearer-token/cookie flows this API uses), the CORS
// spec disallows a wildcard origin anyway, and this project should
// never rely on the browser silently ignoring that mismatch.
let CORS_ORIGINS = (process.env.CORS_ORIGIN || CLIENT_URL)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// PHASE 10D-1: a malformed/empty CORS_ORIGIN (e.g. "," or all-whitespace
// entries) filters down to an empty array. The `cors` package's own
// default when its `origin` option is `undefined` is a wildcard "*"
// (see node_modules/cors/lib/index.js — `!options.origin` is treated as
// "allow any origin"), and `CORS_ORIGINS[0]` on an empty array IS
// `undefined` — so leaving this unguarded would silently open the API to
// every origin, the exact opposite of "never use origin '*'" above. Fail
// safe instead: fall back to the one origin we can trust (CLIENT_URL) and
// log loudly, rather than ever passing an empty/undefined origin to cors().
if (CORS_ORIGINS.length === 0) {
  logger.error("CORS_ORIGIN did not resolve to any valid origin — falling back to CLIENT_URL", {
    corsOriginEnvSet: Boolean(process.env.CORS_ORIGIN),
  });
  CORS_ORIGINS = [CLIENT_URL];
}

const app = express();

// ============================================================
// TRUST PROXY — PHASE 10D-2 verification pass
// ============================================================
// Express's req.ip (used by express-rate-limit's default per-IP
// bucketing, and now logged by requestLogger.js) is the raw socket
// address by default — which, behind ANY reverse proxy/load balancer
// (Render/Railway/AWS ALB/nginx/etc.), is the proxy's own IP, not the
// real client's. That makes rate limiting effectively bucket "the
// proxy" as a single client (everyone shares one limit) rather than
// each real visitor.
//
// The fix is `app.set("trust proxy", ...)`, which tells Express how
// many hops of X-Forwarded-For to trust — but hardcoding `true` (trust
// every hop, unconditionally) is itself a spoofing vector: a client
// could set its OWN X-Forwarded-For header and Express would believe
// it, letting rate limits (and any future IP-based logic) be
// bypassed entirely. This project has no fixed, known-in-advance
// deployment topology (server.js is written to run behind Render,
// Railway, AWS, or plain Docker — see the docker/PaaS-friendly
// stdout/stderr logging elsewhere in this phase), so guessing a
// specific proxy count here would be wrong for some of those targets.
//
// TRUST_PROXY (optional, unset by default — the safe baseline: no
// proxy headers trusted, req.ip is the literal socket address):
//   - unset            -> trust proxy left at Express's default (false)
//   - "false"          -> explicitly false (same as unset, discoverable)
//   - a small integer (e.g. "1") -> trust exactly that many hops
//     closest to the server (the correct value when there is exactly
//     one reverse proxy/load balancer in front of the app — the
//     common case for Render/Railway/a single nginx/ALB in front of
//     one app instance)
//   - "true"           -> trust every hop (only ever correct if EVERY
//     upstream hop is one you control end-to-end; NOT safe if any
//     part of the path is client-reachable without a trusted proxy
//     rewriting the header first)
// Deploy docs should set this explicitly for the real topology rather
// than relying on a guess baked into the code.
const trustProxySetting = resolveTrustProxy(process.env.TRUST_PROXY);
if (trustProxySetting !== undefined) {
  app.set("trust proxy", trustProxySetting);
}


// --- Security & Core Middleware ---
// PHASE 10D-2 — requestId is mounted FIRST, before anything else, so
// literally every request (including ones that never reach a route —
// a bad JSON body, a CORS rejection, a rate-limit block) gets a
// requestId, an X-Request-ID response header, and a start-of-request
// timestamp for duration/slow-request tracking. See
// src/middleware/requestId.js for the full rationale.
app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin: CORS_ORIGINS.length > 1 ? CORS_ORIGINS : CORS_ORIGINS[0],
    credentials: true,
  })
);
app.use(cookieParser());
// `verify` stashes the exact raw request bytes on req.rawBody. Needed
// ONLY so the Razorpay webhook route (src/controllers/payment.controller.js)
// can recompute its HMAC signature over the untouched body — Razorpay
// signs the raw bytes, and re-serializing req.body via JSON.stringify
// can differ in key order/whitespace and silently break verification.
// Every other route is completely unaffected by this.
//
// PHASE 10A: limit lowered from 10mb to 1mb (spec section 30). No
// route in this project accepts file uploads via JSON body today —
// multer (in package.json) is for future multipart file-upload routes,
// which read from the multipart stream, not express.json, so they are
// unaffected by this limit either way. 1mb comfortably covers every
// existing JSON payload (auth, bookings, complaints, admin forms).
app.use(
  express.json({
    limit: "1mb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// PHASE 10D-1 — Mongo operator-injection / HTTP parameter-pollution
// defense in depth, applied globally right after the body parsers (so
// there's a req.body/req.query to sanitize) and before every route.
// See src/middleware/security.js for what this does and does NOT
// protect against — it does not replace the field-level
// destructuring/whitelisting already used throughout the controllers.
app.use(sanitizeMongoQuery);
app.use(preventParameterPollution);

// PHASE 10D-2 — structured, single-line-per-request completion log
// (requestId, method, path, statusCode, durationMs) through the
// centralized logger, replacing morgan (see requestLogger.js for why:
// morgan's format strings can't produce structured/typed fields or
// escalate slow requests to `warn` without effectively reimplementing
// this file). Mounted right after the body/security middleware and
// before rate limiting, so a request logs even if it's ultimately
// rejected by the rate limiter below.
app.use(requestLogger);

// Global baseline rate limit across the whole API. Auth-specific routes
// (login/register/register-worker) additionally sit behind the
// stricter loginLimiter/registerLimiter from
// src/middleware/rateLimiters.js — see routes/auth.routes.js.
//
// PHASE 10D-1: max is tunable via GLOBAL_RATE_LIMIT_MAX so production
// can raise/lower it without a code change; default stays 300 — same
// as before — when the env var isn't set or isn't a valid positive
// integer, so existing deployments and local dev are unaffected.
const parsedGlobalMax = parseInt(process.env.GLOBAL_RATE_LIMIT_MAX, 10);
const GLOBAL_RATE_LIMIT_MAX = Number.isFinite(parsedGlobalMax) && parsedGlobalMax > 0 ? parsedGlobalMax : 300;
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: GLOBAL_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(globalLimiter);

// --- Health Check ---
app.get("/health", (req, res) => {
  res.status(200).json({ success: true, status: "ok", timestamp: new Date().toISOString() });
});

// --- API Routes ---
app.use("/api/v1", apiRoutes);

// --- 404 + Error Handling (must be last) ---
app.use(notFound);
app.use(errorHandler);

// --- Boot Sequence ---
const httpServer = http.createServer(app);
initSocket(httpServer, CORS_ORIGINS);

async function start() {
  await connectDB();

  // PHASE 13A — Redis is infrastructure for caching only (see
  // src/config/redis.js for the full rationale). Deliberately NOT
  // awaited/blocking: unlike connectDB() above (which the app cannot
  // usefully run without), the app must be able to start and serve
  // traffic exactly the same whether Redis connects instantly, connects
  // later, or never connects at all — connectRedis() only kicks off the
  // (non-blocking, auto-retrying) connection attempt.
  connectRedis();

  // PHASE 13B-1 — same non-blocking, never-exits-the-process
  // convention as connectRedis() above: createEmailWorker() returns
  // null (and logs a warning) if REDIS_URL isn't set, and the app
  // must start and serve traffic identically either way — background
  // email delivery is additive infrastructure, not a boot
  // requirement (queueService.js falls back to inline sending when
  // there's no worker to pick jobs up).
  createEmailWorker();

  // PHASE 13B-2A — same non-blocking, never-exits-the-process
  // convention as createEmailWorker() above: createNotificationWorker()
  // returns null (and logs a warning) if REDIS_URL isn't set, and the
  // app must start and serve traffic identically either way —
  // real-time notification delivery is additive infrastructure, not a
  // boot requirement (services/queueService.js falls back to emitting
  // inline when there's no worker to pick jobs up; the Notification
  // document itself is always saved regardless — see
  // services/notification.service.js).
  createNotificationWorker();

  // PHASE 13B-2B — same non-blocking, never-exits-the-process
  // convention as the workers above: createCleanupWorker() returns
  // null (and logs a warning) if REDIS_URL isn't set, and the app
  // must start and serve traffic identically either way — scheduled
  // maintenance is additive infrastructure, not a boot requirement
  // (unlike email/notification, there is no inline fallback for
  // cleanup — nothing in a request path depends on it running).
  createCleanupWorker();

  // Registers (idempotently, via BullMQ's own Job Scheduler — see
  // queues/cleanup.queue.js) the recurring maintenance schedule.
  // Deliberately not awaited: scheduling is best-effort infrastructure
  // setup, not something that should delay the HTTP server binding to
  // PORT, and scheduleCleanupJobs() itself never throws.
  scheduleCleanupJobs();

  httpServer.listen(PORT, () => {
    console.log(`[Server] KaamSetu API running on http://localhost:${PORT}`);
  });
}

start();

// ============================================================
// GRACEFUL SHUTDOWN — PHASE 10D-1
// ============================================================
// On SIGTERM/SIGINT (container stop, `docker stop`, Ctrl+C, PM2/k8s
// restarts): stop accepting NEW connections, let in-flight requests
// finish, then close Socket.IO and the MongoDB connection, then exit.
// A fixed timeout forces exit if something hangs, so a stuck
// connection can never leave the process unkillable.
//
// Deliberately NOT wired into the "unhandled fatal error" path below
// (uncaughtException/unhandledRejection) — those already exit
// immediately, on the standard advice that continuing to serve
// traffic after state has become provably inconsistent is worse than
// a hard, fast exit.
const SHUTDOWN_TIMEOUT_MS = 10_000;
let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[Server] ${signal} received — starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    logger.error("Graceful shutdown timed out — forcing exit", { timeoutMs: SHUTDOWN_TIMEOUT_MS });
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  let closeError = null;

  try {
    const io = getIO();
    if (io) {
      // PHASE 10D-2 fix: socket.io's Server#close() ALREADY closes the
      // underlying httpServer it was attached to (see
      // node_modules/socket.io/dist/index.js — `if (this.httpServer) {
      // this.httpServer.close(...) }`), since initSocket() in this
      // project always attaches socket.io to the SAME httpServer
      // Express uses rather than a separate one. The previous version
      // of this function called `httpServer.close()` a second time
      // afterward regardless, which — because the server was already
      // closed by io.close() — always failed with "Server is not
      // running" and logged a false-positive error on every single
      // graceful shutdown. Fixed by reading the http-close outcome
      // directly off io.close()'s own callback instead of closing the
      // server twice.
      closeError = await new Promise((resolve) => io.close((err) => resolve(err || null)));
      if (closeError) {
        logger.error("Error closing HTTP server", { error: closeError.message });
      } else {
        console.log("[Server] Socket.IO + HTTP server closed — no longer accepting connections");
      }
    } else {
      // Defensive fallback only — initSocket() always runs before
      // shutdown() can fire in this project's normal boot sequence, so
      // this branch should never actually execute.
      closeError = await new Promise((resolve) => {
        httpServer.close((err) => resolve(err || null));
      });
      if (closeError) {
        logger.error("Error closing HTTP server", { error: closeError.message });
      } else {
        console.log("[Server] HTTP server closed — no longer accepting connections");
      }
    }
  } catch (error) {
    closeError = error;
    logger.error("Error closing Socket.IO/HTTP server", { error: error.message });
  }

  // PHASE 13C-1 — close the Socket.IO Redis adapter's publisher/
  // subscriber connections. Runs AFTER io.close() above (so no new
  // cross-instance traffic can arrive first) and BEFORE closeRedis()
  // below (a separate, unrelated connection) — best-effort, no-ops
  // safely if the adapter was never configured (REDIS_URL unset).
  try {
    await closeSocketAdapter();
  } catch (error) {
    logger.error("Error closing Socket.IO Redis adapter connections", { error: error.message });
  }

  // PHASE 13B-1 — stop accepting new email jobs and let any
  // already-running job finish (BullMQ Worker#close() waits for
  // active jobs) BEFORE MongoDB closes below, since job handlers read
  // recipient data from Mongo (see email.worker.js). Best-effort;
  // closeEmailWorker()/closeEmailQueue() never throw and no-op safely
  // if the worker/queue was never started (Redis never configured).
  await closeEmailWorker();
  await closeEmailQueue();

  // PHASE 13B-2A — same reasoning as the email worker/queue shutdown
  // immediately above: stop accepting new notification-emit jobs and
  // let any already-running one finish before MongoDB closes, since a
  // notification job may still be in the middle of an io.to(room).emit()
  // call. Best-effort; both no-op safely if never started (Redis never
  // configured).
  await closeNotificationWorker();
  await closeNotificationQueue();

  // PHASE 13B-2B — same reasoning as the email/notification
  // worker/queue shutdown above: stop accepting new maintenance jobs
  // and let any already-running one finish before MongoDB closes,
  // since a cleanup job may still be in the middle of a User.updateMany()
  // call. Best-effort; both no-op safely if never started (Redis never
  // configured).
  await closeCleanupWorker();
  await closeCleanupQueue();

  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log("[Server] MongoDB connection closed");
    }
  } catch (error) {
    logger.error("Error closing MongoDB connection", { error: error.message });
  }

  // PHASE 13A — best-effort; closeRedis() never throws (see
  // src/config/redis.js) and no-ops if Redis was never configured/
  // connected, so this is always safe to call unconditionally here.
  await closeRedis();

  clearTimeout(forceExitTimer);
  process.exit(closeError ? 1 : exitCode);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// ============================================================
// UNHANDLED FATAL ERRORS — PHASE 10D-1
// ============================================================
// A bug that throws outside any request handler (uncaughtException)
// or a rejected promise nobody attached a .catch() to
// (unhandledRejection) leaves the process in an unknown state.
// Node's own guidance — and this project's — is not to try to keep
// serving traffic after that: log full detail server-side only (never
// to an API client, since there's no request/response for these to
// attach to), then exit so an orchestrator (PM2/Docker/k8s) restarts
// the process clean. Uses the same SHUTDOWN_TIMEOUT_MS-bounded
// shutdown() above so in-flight requests still get a chance to drain
// rather than being cut off mid-response wherever possible.
process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception — shutting down", {
    error: error?.message,
    name: error?.name,
    stack: process.env.NODE_ENV === "production" ? undefined : error?.stack,
  });
  shutdown("uncaughtException", 1);
});

process.on("unhandledRejection", (reason) => {
  // `reason` isn't guaranteed to be an Error (a promise can reject with
  // any value) — handle both shapes without ever forwarding a raw
  // stack trace in production (same convention as errorHandler.js and
  // the uncaughtException handler above).
  const isError = reason instanceof Error;
  logger.error("Unhandled promise rejection — shutting down", {
    error: isError ? reason.message : String(reason),
    name: isError ? reason.name : undefined,
    stack: isError && process.env.NODE_ENV !== "production" ? reason.stack : undefined,
  });
  shutdown("unhandledRejection", 1);
});

export default app;
