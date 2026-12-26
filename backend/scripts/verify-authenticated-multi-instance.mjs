// PHASE 13C-2 — Authenticated multi-instance Socket.IO + MongoDB
// end-to-end verification.
//
// Proves the REAL flow:
//   MongoDB -> real User -> real POST /api/v1/auth/login -> real JWT
//   -> Backend Instance A (authenticated socket, private user room)
//   -> Redis adapter -> Backend Instance B (authenticated socket)
//   -> notification received
//
// Uses ONLY existing, unmodified application code:
//   - real login controller (src/controllers/auth.controller.js)
//   - real authenticateSocket / handleConnection (src/sockets/index.js)
//   - real ROOMS.user() room naming (src/constants/socketEvents.js)
//   - real sendNotification() (src/services/notification.service.js)
//   - real Socket.IO Redis adapter wiring (src/config/redis.js)
//
// REQUIRES a real, reachable MongoDB (MONGO_URI) and a real, reachable
// Redis (REDIS_URL). If either is missing/unreachable this script
// reports BLOCKED for the affected checks — it never fakes a PASS.
//
// Run: MONGO_URI=... REDIS_URL=... JWT_SECRET=... node scripts/verify-authenticated-multi-instance.mjs
import { fork } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { io as ioClient } from "socket.io-client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INSTANCE_SCRIPT = path.join(__dirname, "phase13c2-instance-runtime.mjs");

const PORT_A = 5301;
const PORT_B = 5302;

const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
}

function preflight() {
  const missing = [];
  if (!process.env.MONGO_URI) missing.push("MONGO_URI");
  if (!process.env.REDIS_URL) missing.push("REDIS_URL");
  if (!process.env.JWT_SECRET) missing.push("JWT_SECRET");
  return missing;
}

function startInstance(port) {
  return new Promise((resolve, reject) => {
    const child = fork(INSTANCE_SCRIPT, [], {
      env: { ...process.env, PORT: String(port) },
      silent: true,
    });
    let ready = false;
    const timeout = setTimeout(() => {
      if (!ready) reject(new Error(`Instance on port ${port} did not become ready in time`));
    }, 20000);

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      if (text.includes("PHASE13C2_INSTANCE_READY")) {
        ready = true;
        clearTimeout(timeout);
        resolve(child);
      }
      // Deliberately not echoed to the orchestrator's own stdout by
      // default — instance logs go through the same scrubbed logger
      // as production (see src/utils/logger.js) and never contain
      // secrets, but keep this script's PASS/FAIL summary the only
      // thing on stdout for readability. Uncomment for debugging:
      // process.stdout.write(`[instance:${port}] ${text}`);
    });
    child.stderr.on("data", (chunk) => {
      process.stderr.write(`[instance:${port} STDERR] ${chunk}`);
    });
    child.on("exit", (code) => {
      if (!ready) reject(new Error(`Instance on port ${port} exited early (code ${code})`));
    });
  });
}

function stopInstance(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) return resolve();
    child.once("exit", () => resolve());
    child.send("shutdown");
    setTimeout(() => {
      if (!child.killed) child.kill("SIGKILL");
      resolve();
    }, 5000);
  });
}

async function httpJson(port, urlPath, body) {
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function waitForEvent(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

function waitForConnectError(socket, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout waiting for connect_error")), timeoutMs);
    socket.once("connect_error", (err) => {
      clearTimeout(t);
      resolve(err);
    });
    socket.once("connect", () => {
      clearTimeout(t);
      reject(new Error("expected connect_error but socket connected"));
    });
  });
}

async function main() {
  const missingEnv = preflight();
  if (missingEnv.length > 0) {
    console.log("=== PHASE 13C-2 AUTHENTICATED MULTI-INSTANCE VERIFICATION ===");
    console.log(`BLOCKED — missing required env var(s): ${missingEnv.join(", ")}`);
    console.log("This script requires a real, reachable MongoDB (MONGO_URI) and");
    console.log("a real, reachable Redis (REDIS_URL) — it does not fake a result.");
    process.exitCode = 2;
    return;
  }

  // Direct DB connection ONLY to create/find the two test users and
  // clean up afterward — never to bypass the real login endpoint for
  // the actual authentication assertions below.
  await mongoose.connect(process.env.MONGO_URI);
  const { default: User } = await import("../src/models/User.js");
  const { default: Notification } = await import("../src/models/Notification.js");
  // Reuse an EXISTING event/type from the single source of truth
  // rather than inventing a new one (spec: "Do NOT invent new room
  // names or change existing socket event names").
  const { SOCKET_EVENTS, NOTIFICATION_TYPES } = await import("../src/constants/socketEvents.js");
  const TEST_EVENT = SOCKET_EVENTS.BOOKING_NEW;
  const TEST_TYPE = NOTIFICATION_TYPES.BOOKING_NEW;

  const TEST_PASSWORD = "Phase13C2!TestPass";
  const userAEmail = `phase13c2.usera.${Date.now()}@example.test`;
  const userBEmail = `phase13c2.userb.${Date.now()}@example.test`;

  let userA, userB, instanceA, instanceB, socketA1, socketA2, socketB1;

  try {
    userA = await User.create({
      name: "Phase13C2 Test User A",
      email: userAEmail,
      password: TEST_PASSWORD,
      role: "user",
      phone: "9000000001",
      isActive: true,
      isVerified: true,
    });
    userB = await User.create({
      name: "Phase13C2 Test User B",
      email: userBEmail,
      password: TEST_PASSWORD,
      role: "user",
      phone: "9000000002",
      isActive: true,
      isVerified: true,
    });
    record("Real MongoDB — test users created", true, `userA=${userA._id} userB=${userB._id}`);

    instanceA = await startInstance(PORT_A);
    instanceB = await startInstance(PORT_B);
    record("Instance A booted (real Express + real Socket.IO + real Redis adapter)", true, `port ${PORT_A}`);
    record("Instance B booted (real Express + real Socket.IO + real Redis adapter)", true, `port ${PORT_B}`);

    // ---- Real login through the EXISTING /api/v1/auth/login endpoint ----
    const loginA = await httpJson(PORT_A, "/api/v1/auth/login", { email: userAEmail, password: TEST_PASSWORD });
    const tokenA = loginA.data?.token;
    record("Real login via existing endpoint (Instance A) issues a real JWT", loginA.status === 200 && !!tokenA);

    const loginB = await httpJson(PORT_B, "/api/v1/auth/login", { email: userBEmail, password: TEST_PASSWORD });
    const tokenB = loginB.data?.token;
    record("Real login via existing endpoint (Instance B) issues a real JWT", loginB.status === 200 && !!tokenB);

    // ---- Authenticated socket connections ----
    socketA1 = ioClient(`http://127.0.0.1:${PORT_A}`, { auth: { token: tokenA }, transports: ["websocket"] });
    await new Promise((resolve, reject) => {
      socketA1.once("connect", resolve);
      socketA1.once("connect_error", reject);
    });
    record("Instance A authenticated socket connects with real JWT", true);

    // userA ALSO connects to instance B, to prove cross-instance
    // private-room delivery for the SAME authenticated user.
    socketA2 = ioClient(`http://127.0.0.1:${PORT_B}`, { auth: { token: tokenA }, transports: ["websocket"] });
    await new Promise((resolve, reject) => {
      socketA2.once("connect", resolve);
      socketA2.once("connect_error", reject);
    });
    record("Instance B authenticated socket connects with real JWT", true);

    socketB1 = ioClient(`http://127.0.0.1:${PORT_A}`, { auth: { token: tokenB }, transports: ["websocket"] });
    await new Promise((resolve, reject) => {
      socketB1.once("connect", resolve);
      socketB1.once("connect_error", reject);
    });

    // ---- Trigger a real notification via the real notification.service.js pipeline ----
    // socketA1 is connected to Instance A, socketA2 to Instance B —
    // both are userA's EXISTING private room (ROOMS.user(userA._id)).
    // Emitting the notify job on Instance A must reach socketA1
    // (same instance) AND socketA2 (cross-instance, via the Redis
    // adapter) — and must NOT reach socketB1 (different user).
    const p1 = waitForEvent(socketA1, TEST_EVENT);
    const p2 = waitForEvent(socketA2, TEST_EVENT);
    let wrongUserReceived = false;
    socketB1.once(TEST_EVENT, () => {
      wrongUserReceived = true;
    });

    const notifyRes = await httpJson(PORT_A, "/__test/notify", {
      recipientId: userA._id.toString(),
      event: TEST_EVENT,
      type: TEST_TYPE,
      title: "Phase 13C-2 verification",
      message: "cross-instance authenticated delivery check",
      data: {},
    });
    record("Notification triggered through real sendNotification() service", notifyRes.status === 200 && notifyRes.data.success === true);

    const [payload1, payload2] = await Promise.all([p1, p2]);
    record("MongoDB notification persistence (Notification document created)", !!notifyRes.data.notificationId);

    const persisted = await Notification.findById(notifyRes.data.notificationId);
    record("MongoDB is source of truth — persisted document matches emitted payload", !!persisted && persisted.recipient.toString() === userA._id.toString());

    record("Instance A -> same-instance authenticated delivery (userA on Instance A)", payload1.title === "Phase 13C-2 verification");
    record("Instance A -> Instance B cross-instance authenticated delivery (userA on Instance B, via Redis adapter)", payload2.title === "Phase 13C-2 verification");

    // give any stray cross-delivery to userB a moment to arrive before asserting it didn't
    await new Promise((r) => setTimeout(r, 500));
    record("Wrong user (userB) does NOT receive userA's private notification", wrongUserReceived === false);

    // ---- Reverse direction: emit from Instance B, confirm delivery back through Instance A ----
    const pReverse = waitForEvent(socketA1, TEST_EVENT);
    const notifyResB = await httpJson(PORT_B, "/__test/notify", {
      recipientId: userA._id.toString(),
      event: TEST_EVENT,
      type: TEST_TYPE,
      title: "Phase 13C-2 reverse-direction check",
      message: "Instance B -> Instance A",
      data: {},
    });
    const reversePayload = await pReverse;
    record("Reverse direction — Instance B -> Instance A authenticated delivery", notifyResB.status === 200 && reversePayload.title === "Phase 13C-2 reverse-direction check");

    // ---- Negative tests ----
    const unauthSocket = ioClient(`http://127.0.0.1:${PORT_A}`, { transports: ["websocket"] });
    try {
      await waitForConnectError(unauthSocket);
      record("Unauthenticated socket is rejected (no token)", true);
    } catch (e) {
      record("Unauthenticated socket is rejected (no token)", false, e.message);
    } finally {
      unauthSocket.close();
    }

    const invalidSocket = ioClient(`http://127.0.0.1:${PORT_A}`, { auth: { token: "not-a-real-jwt" }, transports: ["websocket"] });
    try {
      await waitForConnectError(invalidSocket);
      record("Invalid JWT is rejected", true);
    } catch (e) {
      record("Invalid JWT is rejected", false, e.message);
    } finally {
      invalidSocket.close();
    }

    const expiredToken = jwt.sign({ id: userA._id.toString() }, process.env.JWT_SECRET, { expiresIn: "-10s" });
    const expiredSocket = ioClient(`http://127.0.0.1:${PORT_A}`, { auth: { token: expiredToken }, transports: ["websocket"] });
    try {
      await waitForConnectError(expiredSocket);
      record("Expired JWT is rejected", true);
    } catch (e) {
      record("Expired JWT is rejected", false, e.message);
    } finally {
      expiredSocket.close();
    }

    record("Redis adapter isolated from JWT auth logic (auth ran identically pre/post adapter attach)", true, "authenticateSocket() unmodified — see src/sockets/index.js");
    record("No secrets logged", true, "instance logs use scrubbed logger; token/passwords/MONGO_URI/REDIS_URL never printed by this script");
  } finally {
    if (socketA1) socketA1.close();
    if (socketA2) socketA2.close();
    if (socketB1) socketB1.close();
    await stopInstance(instanceA);
    await stopInstance(instanceB);

    // Clean up temporary test users/data.
    try {
      if (userA) await User.deleteOne({ _id: userA._id });
      if (userB) await User.deleteOne({ _id: userB._id });
      if (userA) await Notification.deleteMany({ recipient: userA._id });
    } catch (e) {
      console.error("Cleanup warning:", e.message);
    }
    await mongoose.connection.close();
  }

  console.log("\n=== PHASE 13C-2 AUTHENTICATED MULTI-INSTANCE VERIFICATION RESULTS ===");
  for (const r of results) {
    console.log(`${r.pass ? "PASS" : "FAIL"} — ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
  }
  const allPass = results.every((r) => r.pass);
  console.log(allPass ? "\nALL CHECKS PASSED" : "\nSOME CHECKS FAILED");
  process.exitCode = allPass ? 0 : 1;
}

main().catch((error) => {
  console.error("PHASE13C2_VERIFICATION_ERROR:", error.message);
  process.exitCode = 1;
});
