import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { ROOMS } from "../constants/socketEvents.js";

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
 * socket.io auth middleware. Mirrors middleware/auth.js `protect`
 * exactly (same JWT_SECRET, same User lookup, same isActive check) —
 * intentionally duplicated in shape rather than imported, since Express
 * middleware and Socket.IO middleware have different signatures, but
 * the actual verification RULES are identical to the HTTP auth flow.
 * No separate/parallel auth mechanism is introduced.
 */
async function authenticateSocket(socket, next) {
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
      console.error("[Socket.IO] JWT_SECRET is not configured");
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

    // Trusted, server-verified identity — never taken from anything the
    // client sends independently (no client-supplied userId/role is ever
    // read here or anywhere downstream of this point).
    socket.user = user;
    return next();
  } catch (error) {
    console.error("[Socket.IO] auth middleware error:", error.message);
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
 * Initializes Socket.IO on top of the existing HTTP server. Safe to
 * call multiple times — returns the existing instance instead of
 * creating a second one.
 */
export function initSocket(httpServer) {
  if (io) {
    return io;
  }

  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5173",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use(authenticateSocket);

  io.on("connection", (socket) => {
    const user = socket.user;
    console.log(`[Socket.IO] Connected: user=${user._id} role=${user.role} socket=${socket.id}`);

    try {
      joinRoomsForUser(socket);
    } catch (error) {
      // Never let a bad room-join crash the connection or the server.
      console.error("[Socket.IO] room join error:", error.message);
    }

    socket.on("disconnect", (reason) => {
      console.log(`[Socket.IO] Disconnected: user=${user._id} reason=${reason}`);
    });

    // Defensive: log and swallow any unexpected socket-level error
    // instead of letting it bubble up and crash the process.
    socket.on("error", (error) => {
      console.error(`[Socket.IO] socket error (user=${user._id}):`, error?.message);
    });

    // IMPORTANT: no other client -> server event handlers are registered.
    // Socket.IO is notification delivery only in this project — clients
    // cannot emit events that change booking/worker state, join other
    // users' rooms, or impersonate anyone. All state changes go through
    // the HTTP API (see controllers/*.js), which then calls the
    // notification service to emit the resulting event.
  });

  return io;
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
