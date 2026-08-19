// Manual multi-instance verification script for PHASE 13C-1.
//
// Purpose: prove that an event emitted from Backend Instance A reaches a
// client connected to Backend Instance B, using the EXACT SAME adapter
// wiring the app itself uses (createSocketAdapterConnections() +
// @socket.io/redis-adapter's createAdapter()), against a REAL Redis
// server — not a mock.
//
// This intentionally does NOT go through the app's JWT/Mongo auth layer
// (no MongoDB is available in this sandbox — see report), so it verifies
// PART 9/10 (cross-instance event + room delivery via the adapter) but
// not PART 11 (private user room delivery through real authenticated
// sockets, which requires a live MongoDB with real User documents).
import http from "node:http";
import { Server } from "socket.io";
import { io as ioClient } from "socket.io-client";
import { createSocketAdapterConnections } from "../src/config/redis.js";
import { createAdapter } from "@socket.io/redis-adapter";

process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

async function makeInstance(port) {
  const httpServer = http.createServer();
  const io = new Server(httpServer, { cors: { origin: "*" } });
  const { pubClient, subClient } = createSocketAdapterConnections();
  await Promise.all([
    new Promise((res) => pubClient.once("ready", res)),
    new Promise((res) => subClient.once("ready", res)),
  ]);
  io.adapter(createAdapter(pubClient, subClient));
  await new Promise((res) => httpServer.listen(port, res));
  return { io, httpServer, pubClient, subClient };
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

async function main() {
  const results = [];

  const A = await makeInstance(5101);
  const B = await makeInstance(5102);

  const clientA = ioClient("http://localhost:5101", { transports: ["websocket"] });
  const clientB = ioClient("http://localhost:5102", { transports: ["websocket"] });
  await Promise.all([
    new Promise((res) => clientA.once("connect", res)),
    new Promise((res) => clientB.once("connect", res)),
  ]);

  // ---- PART 9: plain cross-instance event ----
  {
    const p = waitForEvent(clientB, "ping:fromA");
    A.io.emit("ping:fromA", { hello: "from A" });
    const payload = await p;
    results.push(["PART 9 — A emits, B (different instance) receives", payload.hello === "from A"]);
  }
  {
    const p = waitForEvent(clientA, "ping:fromB");
    B.io.emit("ping:fromB", { hello: "from B" });
    const payload = await p;
    results.push(["PART 9 (reverse) — B emits, A (different instance) receives", payload.hello === "from B"]);
  }

  // ---- PART 10: cross-instance ROOM delivery ----
  const ROOM = "test-room-42";
  A.io.sockets.sockets.get(clientA.id)?.join(ROOM);
  // clientA is connected to instance A -> join the room on instance A's io
  await new Promise((res) => {
    const s = A.io.sockets.sockets.get(clientA.id);
    s.join(ROOM);
    res();
  });
  await new Promise((res) => {
    const s = B.io.sockets.sockets.get(clientB.id);
    s.join(ROOM);
    res();
  });
  {
    const pA = waitForEvent(clientA, "room:fromA");
    const pB = waitForEvent(clientB, "room:fromA");
    A.io.to(ROOM).emit("room:fromA", { msg: "room broadcast from A" });
    const [rA, rB] = await Promise.all([pA, pB]);
    results.push(["PART 10 — room emit from A reaches client on A", !!rA]);
    results.push(["PART 10 — room emit from A reaches client on B (cross-instance)", !!rB]);
  }
  {
    const pA = waitForEvent(clientA, "room:fromB");
    const pB = waitForEvent(clientB, "room:fromB");
    B.io.to(ROOM).emit("room:fromB", { msg: "room broadcast from B" });
    const [rA, rB] = await Promise.all([pA, pB]);
    results.push(["PART 10 (reverse) — room emit from B reaches client on A (cross-instance)", !!rA]);
    results.push(["PART 10 (reverse) — room emit from B reaches client on B", !!rB]);
  }

  console.log("\n=== MULTI-INSTANCE ADAPTER VERIFICATION RESULTS ===");
  let allPass = true;
  for (const [name, pass] of results) {
    console.log(`${pass ? "PASS" : "FAIL"} — ${name}`);
    if (!pass) allPass = false;
  }
  console.log(allPass ? "\nALL CHECKS PASSED" : "\nSOME CHECKS FAILED");

  clientA.close();
  clientB.close();
  await new Promise((res) => A.io.close(res));
  await new Promise((res) => B.io.close(res));
  process.exit(allPass ? 0 : 1);
}

main().catch((err) => {
  console.error("Verification script error:", err);
  process.exit(1);
});
