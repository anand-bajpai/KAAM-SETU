import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import connectDB from "./src/config/db.js";
import { assertSecurityEnv } from "./src/config/env.js";
import apiRoutes from "./src/routes/index.js";
import { notFound, errorHandler } from "./src/middleware/errorHandler.js";
import { initSocket } from "./src/sockets/index.js";

// PHASE 10A — validate security-critical env vars (JWT_SECRET) BEFORE
// the app is constructed or the HTTP server starts accepting
// connections. Exits the process in production if misconfigured
// rather than booting into a state where every authenticated request
// would silently fail (or, worse, could ever fall back to an insecure
// default) — see src/config/env.js for the full rationale.
assertSecurityEnv();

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
const CORS_ORIGINS = (process.env.CORS_ORIGIN || CLIENT_URL)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const app = express();

// --- Security & Core Middleware ---
app.use(helmet());
app.use(
  cors({
    origin: CORS_ORIGINS.length > 1 ? CORS_ORIGINS : CORS_ORIGINS[0],
    credentials: true,
  })
);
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
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Global baseline rate limit across the whole API. Auth-specific routes
// (login/register/register-worker) additionally sit behind the
// stricter loginLimiter/registerLimiter from
// src/middleware/rateLimiters.js — see routes/auth.routes.js.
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
