import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { isAccessTokenRevoked } from "../utils/tokens.js";
import { ROOMS } from "../constants/socketEvents.js";
import logger from "../utils/logger.js";
import { createSocketAdapterConnections, closeSocketAdapterConnections } from "../config/redis.js";

/**
 * ============================================================
 * SOCKET.IO — REAL-TIME LAYER
 * ============================================================
 *
 * This is the ONLY place Socket.IO is initialized. server.js calls
 * initSocket(httpServer) exactly once at boot, on top of the SAME
 * HTTP server Express uses — there is no second server/port.
 *
 * Responsibilities of this file:
 *   1. Authenticate every socket connection using the existing JWT
 *      system (no separate auth mechanism).
 *   2. Join each authenticated socket into the private/role rooms it
 *      is trusted to receive events on (never rooms the client asks for).
 *
 * Socket.IO here is notification delivery ONLY. It never changes
 * database state — that remains the job of the HTTP API (see
 * controllers/*.js). Controllers call the helpers in
 * services/notification.service.js *after* a successful DB write,
 * and those helpers use getIO() from this file to emit.
 * ============================================================
 */

let io = null;

/**
 * Holds the { pubClient, subClient } pair created for the Socket.IO
 * Redis adapter, or null if the adapter was never configured (no
 * REDIS_URL) or hasn't been initialized yet. Kept here — not
 * exported directly — so getSocketAdapterStatus()/closeSocketAdapter()
 * below are the only things that touch it, same "one owner" shape as
 * the `io` variable itself.
 */
let adapterConnections = null;

/**
 * Tracks adapter connectivity for the health endpoint (PHASE 13C-1,
 * spec section 16). Mirrors config/redis.js#isRedisReady()'s
 * convention: a boolean flipped by the pub/sub clients' own
 * connect/close events, never inferred indirectly.
 *   - "not_configured": REDIS_URL isn't set — single-instance mode,
 *     exactly like before this phase.
 *   - "connected": both pub and sub connections are currently ready.
 *   - "disconnected": REDIS_URL is set but at least one of the two
 *     connections is not currently ready (mid-reconnect or down).
 */
let adapterPubReady = false;
let adapterSubReady = false;

export function getSocketAdapterStatus() {
  if (!process.env.REDIS_URL) return "not_configured";
  return adapterPubReady && adapterSubReady ? "connected" : "disconnected";
}

/**
 * socket.io auth middleware. Mirrors middleware/auth.js `protect`
 * exactly (same JWT_SECRET, same User lookup, same isActive check) —
 * intentionally duplicated in shape rather than imported, since Express
 * middleware and Socket.IO middleware have different signatures, but
 * the actual verification RULES are identical to the HTTP auth flow.
 * No separate/parallel auth mechanism is introduced.
 */
export async function authenticateSocket(socket, next) {
  try {
    // Client is expected to connect with `auth: { token: JWT }`. Also
    // accept an Authorization header as a fallback for non-browser clients.
    const bearer = socket.handshake.headers?.authorization;
    const token =
      socket.handshake.auth?.token ||
      (bearer?.startsWith("Bearer ") ? bearer.split(" ")[1] : null);

    if (!token) {
      return next(new Error("Authentication required — no token provided"));
    }

    if (!process.env.JWT_SECRET) {
      // Server misconfiguration — never expose why to the client.
      logger.error("Socket.IO JWT_SECRET is not configured");
      return next(new Error("Server misconfiguration"));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return next(new Error("Invalid or expired token"));
    }

    const user = await User.findById(decoded.id);

    if (!user) {
      return next(new Error("User not found"));
    }

    if (!user.isActive) {
      return next(new Error("Account is inactive"));
    }

    // Phase 3: a socket opened before a password change or logout-all must not stay authorized.
    if (isAccessTokenRevoked(decoded, user)) {
      return next(new Error("Session has been revoked"));
    }

    // Trusted, server-verified identity — never taken from anything the
    // client sends independently (no client-supplied userId/role is ever
    // read here or anywhere downstream of this point).
    socket.user = user;
    return next();
  } catch (error) {
    // NOTE: never logs the token itself — only the resulting error
    // message (e.g. "User not found" / a DB lookup failure), same as
    // the errorHandler.js convention for JWT errors (spec section 6/22
    // — no token/JWT content in any log).
    logger.error("Socket.IO auth middleware error", { error: error.message });
    return next(new Error("Authentication failed"));
  }
}

/**
 * Joins a freshly-authenticated socket into every room it is entitled
 * to, based ONLY on socket.user (server-verified). Clients cannot
 * request additional joins — there is no "join room" handler exposed.
 */
function joinRoomsForUser(socket) {
  const user = socket.user;

  // Every authenticated user — any role — gets a private personal room.
  // This is what powers user-targeted booking events (booking:accepted,
  // booking:started, booking:completed).
  socket.join(ROOMS.user(user._id.toString()));

  if (user.role === "worker") {
    // Separate private room for worker-targeted job/verification events
    // (booking:new, booking:cancelled, worker:approved/rejected/suspended).
    socket.join(ROOMS.worker(user._id.toString()));
  }

  if (user.role === "admin") {
    socket.join(ROOMS.ADMIN);
    // City rooms mirror adminProfile.managedCities at connection time.
    // NOTE: verification/booking notifications to admins are actually
    // targeted per-admin (via ROOMS.user) by notification.service.js,
    // which re-reads managedCities from the DB on every emit — that's
    // what keeps a mid-session managedCities change correct without
    // requiring a reconnect. These city rooms exist for any other
    // city-wide broadcast a future feature might want.
    (user.adminProfile?.managedCities || []).forEach((city) => {
      socket.join(ROOMS.city(city));
    });
  }

  if (user.role === "super_admin") {
    // super_admin sees everything an admin does, plus its own room.
    socket.join(ROOMS.ADMIN);
    socket.join(ROOMS.SUPER_ADMIN);
  }
}

/**
 * Runs for every freshly-authenticated socket connection. Extracted as
 * its own function (PHASE 10D-2) so connection/disconnect/error
 * logging can be unit-tested against a fake socket, without needing a
 * real Socket.IO server — same logic `io.on("connection", ...)` below
 * always ran inline before this refactor.
 */
export function handleConnection(socket) {
  const user = socket.user;
  // NOTE: only server-verified identity fields (user id, role,
  // socket id) are ever logged here — never the auth token/JWT that
  // got this socket authenticated in the first place (spec section
  // 14/22).
  logger.info("Socket.IO connected", { userId: user._id.toString(), role: user.role, socketId: socket.id });

  try {
    joinRoomsForUser(socket);
  } catch (error) {
    // Never let a bad room-join crash the connection or the server.
    logger.error("Socket.IO room join error", { userId: user._id.toString(), error: error.message });
  }

  socket.on("disconnect", (reason) => {
    logger.info("Socket.IO disconnected", { userId: user._id.toString(), socketId: socket.id, reason });
  });

  // Defensive: log and swallow any unexpected socket-level error
  // instead of letting it bubble up and crash the process. Never
  // logs the raw `error` object — only its message — since some
  // socket-level errors (e.g. from engine.io transport internals)
  // can carry handshake/auth details on other properties.
  socket.on("error", (error) => {
    logger.error("Socket.IO socket error", { userId: user._id.toString(), socketId: socket.id, error: error?.message });
  });

  // IMPORTANT: no other client -> server event handlers are registered.
  // Socket.IO is notification delivery only in this project — clients
  // cannot emit events that change booking/worker state, join other
  // users' rooms, or impersonate anyone. All state changes go through
  // the HTTP API (see controllers/*.js), which then calls the
  // notification service to emit the resulting event.
}

/**
 * ============================================================
 * PHASE 13C-1 — Socket.IO Redis adapter (horizontal scaling)
 * ============================================================
 * Current deployment (render.yaml): a SINGLE Web Service instance —
 * `services[0]` has no `numInstances` set, which defaults to 1. In
 * that topology the adapter below is inert extra plumbing, not a
 * requirement: every connected socket and every `io.to(room).emit()`
 * call already lives in one process.
 *
 * It exists now so that IF this app is ever deployed as MULTIPLE
 * concurrent instances (Render's "Num Instances" > 1, or any
 * horizontal autoscaling), it keeps working with zero code changes —
 * only a REDIS_URL and an instance-count change in the platform
 * config (spec section 21/22). Without it, a client connected to
 * instance A would never receive an event emitted from instance B
 * (each process only knows about its own sockets/rooms), silently
 * breaking real-time delivery for some fraction of users depending on
 * load-balancer routing.
 *
 * Wiring, if REDIS_URL is configured:
 *
 *   pubClient, subClient  (config/redis.js#createSocketAdapterConnections)
 *         ↓
 *   createAdapter(pubClient, subClient)   (@socket.io/redis-adapter)
 *         ↓
 *   io.adapter(...)
 *
 * If REDIS_URL is NOT configured, initSocket() skips this entirely —
 * `io` keeps Socket.IO's default in-memory adapter, exactly the
 * pre-13C-1 behavior. This is intentionally the same "optional,
 * degrade to single-process behavior" convention as every other
 * Redis-backed feature in this codebase (cache, BullMQ workers) — see
 * config/redis.js.
 * ============================================================
 */
function attachRedisAdapter(ioInstance) {
  const connections = createSocketAdapterConnections();
  if (!connections) {
    logger.warn("REDIS_URL is not set — Socket.IO running in single-instance mode (no cross-instance adapter).");
    return;
  }

  const { pubClient, subClient } = connections;

  pubClient.on("ready", () => {
    adapterPubReady = true;
    logger.info("Socket.IO Redis adapter publisher connected");
  });
  pubClient.on("close", () => {
    if (adapterPubReady) {
      logger.warn("Socket.IO Redis adapter publisher connection closed — cross-instance events degraded");
    }
    adapterPubReady = false;
  });

  subClient.on("ready", () => {
    adapterSubReady = true;
    logger.info("Socket.IO Redis adapter subscriber connected");
  });
  subClient.on("close", () => {
    if (adapterSubReady) {
      logger.warn("Socket.IO Redis adapter subscriber connection closed — cross-instance events degraded");
    }
    adapterSubReady = false;
  });

  // NOTE: pubClient/subClient already log their own "error" events
  // (with the URL scrubbed) inside createSocketAdapterConnections() —
  // nothing additional to wire here.

  ioInstance.adapter(createAdapter(pubClient, subClient));
  adapterConnections = connections;

  logger.info("Socket.IO Redis adapter attached — events will fan out across instances via Redis pub/sub");
}

/**
 * Initializes Socket.IO on top of the existing HTTP server. Safe to
 * call multiple times — returns the existing instance instead of
 * creating a second one.
 *
 * PHASE 10D-1: accepts the same resolved CORS_ORIGINS array server.js
 * builds for Express (supports one or more comma-separated origins,
 * never falls back to "*"). Previously this read CLIENT_URL directly
 * and ignored CORS_ORIGIN entirely — a production deployment using
 * CORS_ORIGIN with multiple origins (but not CLIENT_URL) would have
 * its Socket.IO CORS silently fall back to the localhost dev default,
 * breaking real-time connections from the actual frontend origin.
 * `allowedOrigins` defaults to CLIENT_URL for any existing caller
 * (e.g. a test) that doesn't pass it explicitly.
 */
export function initSocket(httpServer, allowedOrigins) {
  if (io) {
    return io;
  }

  const origins = allowedOrigins && allowedOrigins.length > 0
    ? allowedOrigins
    : [process.env.CLIENT_URL || "http://localhost:5173"];

  io = new Server(httpServer, {
    cors: {
      origin: origins.length > 1 ? origins : origins[0],
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use(authenticateSocket);

  io.on("connection", handleConnection);

  // PHASE 13C-1 — optional, degrades to in-memory adapter if
  // REDIS_URL isn't set. See attachRedisAdapter() doc comment above.
  attachRedisAdapter(io);

  return io;
}

/**
 * Closes the Socket.IO Redis adapter's publisher/subscriber Redis
 * connections. Called from server.js's graceful shutdown, alongside
 * closeRedis()/closeEmailWorker()/etc. No-ops safely if the adapter
 * was never configured (REDIS_URL unset) or initSocket() was never
 * called.
 */
export async function closeSocketAdapter() {
  if (!adapterConnections) return;
  await closeSocketAdapterConnections(adapterConnections);
  adapterConnections = null;
  adapterPubReady = false;
  adapterSubReady = false;
}

/**
 * Lets controllers/services reach the live Socket.IO instance without
 * importing server.js (which would create a circular import). Returns
 * null if called before initSocket() has run — callers must treat a
 * null io as "no one is listening right now" and simply skip the
 * real-time emit (the Notification document is still saved, so nothing
 * is lost — see services/notification.service.js).
 */
export function getIO() {
  return io;
}

export default initSocket;
