import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import connectDB from "./src/config/db.js";
import apiRoutes from "./src/routes/index.js";
import { notFound, errorHandler } from "./src/middleware/errorHandler.js";
import { initSocket } from "./src/sockets/index.js";

const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

const app = express();

// --- Security & Core Middleware ---
app.use(helmet());
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);
// `verify` stashes the exact raw request bytes on req.rawBody. Needed
// ONLY so the Razorpay webhook route (src/controllers/payment.controller.js)
// can recompute its HMAC signature over the untouched body — Razorpay
// signs the raw bytes, and re-serializing req.body via JSON.stringify
// can differ in key order/whitespace and silently break verification.
// Every other route is completely unaffected by this.
app.use(
  express.json({
    limit: "10mb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Basic rate limiting — tune per-route once auth/booking endpoints exist
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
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
initSocket(httpServer);

async function start() {
  await connectDB();
  httpServer.listen(PORT, () => {
    console.log(`[Server] KaamSetu API running on http://localhost:${PORT}`);
  });
}

start();

export default app;
