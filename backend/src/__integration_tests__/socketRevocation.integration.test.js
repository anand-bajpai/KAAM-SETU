import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import { io as ioClient } from "socket.io-client";
import User from "../models/User.js";
import { initSocket, getIO } from "../sockets/index.js";

/**
 * ============================================================
 * SOCKET.IO HANDSHAKE — revoked access tokens (Phase 3)
 * ============================================================
 * A socket that presents an access token issued before a password change, reset, or
 * logout-all must be refused at the handshake. A token issued after the cutoff connects.
 * Uses a real Socket.IO server and client on a local port (no Redis adapter: REDIS_URL is unset).
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping socket revocation tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p3sock-${Date.now()}`;
let httpServer;
let port;
let user;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

function connectWith(token) {
  return new Promise((resolve) => {
    const client = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
    });
    const done = (result) => {
      client.close();
      resolve(result);
    };
    client.once("connect", () => done({ connected: true }));
    client.once("connect_error", (err) => done({ connected: false, message: err.message }));
    setTimeout(() => done({ connected: false, message: "timeout" }), 5000).unref();
  });
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  user = await User.create({
    name: "Socket Revocation User",
    email: `sock-${TAG}@test.local`,
    phone: "",
    password: "password123",
    role: "user",
    isVerified: true,
  });

  httpServer = http.createServer();
  initSocket(httpServer, ["http://localhost:5173"]);
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  port = httpServer.address().port;
});

after(async () => {
  if (skip) return;
  try {
    const io = getIO();
    if (io) await new Promise((resolve) => io.close(resolve));
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.connection.db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

test("socket: a token issued before a revocation cutoff is refused at the handshake", { skip }, async () => {
  const beforeCutoff = jwt.sign({ id: String(user._id), role: user.role, iatMs: Date.now() }, process.env.JWT_SECRET, { expiresIn: "1h" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await User.updateOne({ _id: user._id }, { $set: { tokensValidAfter: new Date() } });

  const result = await connectWith(beforeCutoff);
  assert.equal(result.connected, false, "revoked token must not connect");
  assert.match(result.message, /revoked/i);
});

test("socket: a token issued after the cutoff connects", { skip }, async () => {
  const afterCutoff = jwt.sign({ id: String(user._id), role: user.role, iatMs: Date.now() }, process.env.JWT_SECRET, { expiresIn: "1h" });
  const result = await connectWith(afterCutoff);
  assert.equal(result.connected, true, `fresh token should connect; got: ${result.message}`);
});
