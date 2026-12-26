// PHASE 13C-2 — real backend "instance" runtime used by
// verify-authenticated-multi-instance.mjs.
//
// This is NOT a second implementation of the server. It boots the
// SAME real modules server.js uses for the pieces this test needs
// (Express + the real auth routes + the real initSocket()/getIO()
// Socket.IO pipeline, all against the real MONGO_URI/REDIS_URL/
// JWT_SECRET passed in via env vars) — so authentication, JWT
// verification, room joins, and the Redis adapter wiring are the
// EXACT code paths production uses, not stand-ins.
//
// Deliberately does NOT import server.js directly, because server.js
// installs process-wide SIGTERM/SIGINT/uncaughtException handlers and
// calls assertSecurityEnv()/assertDatabaseEnv() (process.exit(1) on
// failure) — appropriate for the real app's single-process boot, but
// wrong for a harness the orchestrator needs to start/stop N times
// per run and control the exit of directly.
//
// The ONLY thing added beyond real app wiring is a single test-only
// route, POST /__test/notify, and it does not reimplement
// notification delivery — it calls the real, unmodified
// services/notification.service.js#sendNotification with the
// caller-supplied fields, exactly as booking/worker controllers do
// after a real DB write. No business logic (authenticateSocket,
// room constants, event names, notification persistence) is
// modified, bypassed, or duplicated.
import "dotenv/config";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import connectDB from "../src/config/db.js";
import authRoutes from "../src/routes/auth.routes.js";
import { initSocket, closeSocketAdapter } from "../src/sockets/index.js";
import { sendNotification } from "../src/services/notification.service.js";
import { closeRedis } from "../src/config/redis.js";
import { createNotificationWorker, closeNotificationWorker } from "../src/workers/notification.worker.js";
import { closeNotificationQueue } from "../src/queues/notification.queue.js";

const PORT = Number(process.env.PORT);
if (!PORT) {
  console.error("PHASE13C2_INSTANCE: PORT env var is required");
  process.exit(1);
}

const app = express();
app.use(express.json());
app.use("/api/v1/auth", authRoutes);

// Test-only harness endpoint — calls the real sendNotification()
// service function unmodified. Not mounted under /api/v1 so it can
// never be confused with a real product route.
app.post("/__test/notify", async (req, res) => {
  try {
    const { recipientId, room, event, type, title, message, data } = req.body;
    const notification = await sendNotification({ recipientId, room, event, type, title, message, data });
    res.json({ success: true, notificationId: notification._id.toString() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get("/__test/health", (req, res) => {
  res.json({ success: true, port: PORT, mongoState: mongoose.connection.readyState });
});

const httpServer = http.createServer(app);
initSocket(httpServer, [process.env.CLIENT_URL || "http://localhost:5173"]);

async function main() {
  await connectDB();
  const worker = createNotificationWorker();
  if (!worker) throw new Error("Test requires a notification worker");
  await worker.waitUntilReady();
  httpServer.listen(PORT, "127.0.0.1", () => {
    // Structured single-line marker the orchestrator's child_process
    // stdout listener waits for. Never logs MONGO_URI/REDIS_URL/JWT_SECRET.
    console.log(`PHASE13C2_INSTANCE_READY port=${PORT}`);
  });
}

main().catch((error) => {
  console.error("PHASE13C2_INSTANCE_FAILED", error.message);
  process.exit(1);
});

process.on("message", async (msg) => {
  if (msg === "shutdown") {
    try {
      await new Promise((resolve) => httpServer.close(resolve));
      await closeNotificationWorker();
      await closeNotificationQueue();
      await closeSocketAdapter();
      await closeRedis();
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
    } finally {
      process.exit(0);
    }
  }
});
