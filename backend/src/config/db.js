import mongoose from "mongoose";
import logger from "../utils/logger.js";

/**
 * ============================================================
 * MONGODB CONNECTION LIFECYCLE LOGGING — PHASE 10D-2
 * ============================================================
 *
 * Registered once (idempotent — see the guard below) so a MongoDB
 * connection lifecycle event is visible in the logs no matter which
 * phase of the app's life it happens in: initial boot, a mid-session
 * drop (network blip, replica set failover), or Mongoose's own
 * automatic reconnection.
 *
 * NEVER logs `uri`/the connection string, credentials, or any other
 * value that could contain them — only the lifecycle event name and,
 * for errors, a SCRUBBED version of the driver's error message (spec
 * section 12). Most connection-error messages ("connection timed
 * out", "auth failed") never contain the URI at all, but a small
 * number of driver/DNS error classes do interpolate the connection
 * string verbatim into `error.message` — `scrubConnectionString()`
 * below strips any `mongodb://`/`mongodb+srv://` substring (which is
 * exactly where credentials would live) out of any string before it
 * is ever handed to the logger, so this is safe regardless of which
 * error shape the driver throws.
 * ============================================================
 */
let lifecycleListenersRegistered = false;

const MONGO_URI_PATTERN = /mongodb(\+srv)?:\/\/[^\s"']+/gi;

/**
 * Removes any embedded MongoDB connection string (which may itself
 * contain a username/password) from an arbitrary string before it is
 * logged. Safe to call on any string, including ones that don't
 * contain a URI at all (no-op in that case).
 */
export function scrubConnectionString(message) {
  if (typeof message !== "string") return message;
  return message.replace(MONGO_URI_PATTERN, "mongodb://[REDACTED]");
}

function registerConnectionLifecycleLogging() {
  if (lifecycleListenersRegistered) return;
  lifecycleListenersRegistered = true;

  mongoose.connection.on("connected", () => {
    logger.info("MongoDB connected");
  });

  mongoose.connection.on("disconnected", () => {
    logger.warn("MongoDB disconnected");
  });

  mongoose.connection.on("reconnected", () => {
    logger.info("MongoDB reconnected");
  });

  mongoose.connection.on("error", (error) => {
    // error.message only, scrubbed — never the full error object,
    // which for some driver error classes can carry the connection
    // options (including the URI) as a property.
    logger.error("MongoDB connection error", { error: scrubConnectionString(error?.message) });
  });
}

/**
 * Establishes the MongoDB connection using Mongoose.
 * Call once from server.js on boot. Exits the process on failure
 * so orchestration tools (PM2, Docker, k8s) can restart cleanly.
 */
export async function connectDB() {
  const uri = process.env.MONGO_URI;

  registerConnectionLifecycleLogging();

  if (!uri) {
    // PHASE 10E-2: in production this point is never reached with a
    // missing URI — src/config/env.js#assertDatabaseEnv() already
    // exits the process at boot, before server.js ever calls
    // connectDB(). This warn-and-continue path is now reachable only
    // in development/test (or if connectDB() is ever invoked directly
    // from a script outside the normal server.js boot sequence) —
    // preserved as-is, unchanged, exactly as it behaved before this
    // phase, per the existing db.unit.test.js coverage.
    logger.warn("MONGO_URI is not set — skipping database connection. Add it to backend/.env when ready.");
    return;
  }

  logger.info("MongoDB connecting");

  try {
    // NOTE: no separate "connected successfully" log here — the
    // "connected" listener registered above already logs this exact
    // event once mongoose.connect() resolves. Logging it a second time
    // here would just duplicate the same completed request... er,
    // completed CONNECTION (spec section 10/26 — "remove unnecessary
    // duplicate console logging where appropriate").
    await mongoose.connect(uri);
  } catch (error) {
    logger.error("MongoDB connection failed", { error: scrubConnectionString(error?.message) });
    process.exit(1);
  }
}

export { registerConnectionLifecycleLogging };

export default connectDB;
