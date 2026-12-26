import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import authRouter from "../routes/auth.routes.js";
import { hashSecret } from "../utils/tokens.js";
import { REFRESH_COOKIE_NAME } from "../services/session.service.js";

/**
 * ============================================================
 * SESSION REVOCATION — access tokens over real HTTP (Phase 3)
 * ============================================================
 * Before Phase 3, an access token stayed valid after a password change, a password reset, or
 * logout-all, for as long as its lifetime. These tests walk each flow over HTTP and check that
 * the old token is refused (401), the refresh path still works, and other users are unaffected.
 * GET /auth/me is a protect()-guarded route, so it exercises the middleware check directly.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping session revocation tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p3s-${Date.now()}`;
const PASSWORD = "password123";
const NEW_PASSWORD = "newpassword456";
let server;
let baseUrl;
const users = {};

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function call(method, path, { token, body, cookie } = {}) {
  const headers = { "X-Requested-With": "XMLHttpRequest" };
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? JSON.parse(text) : null,
    setCookie: res.headers.getSetCookie?.() ?? [],
  };
}

function refreshCookieFrom(setCookie) {
  const pair = setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  assert.ok(pair, "expected a refresh cookie in the response");
  return pair;
}

async function login(email, password = PASSWORD) {
  const res = await call("POST", "/auth/login", { body: { email, password } });
  assert.equal(res.status, 200, `login failed: ${res.status}`);
  return res.body.token;
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  users.main = await User.create({
    name: "Revocation Main",
    email: `main-${TAG}@test.local`,
    phone: "",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  users.other = await User.create({
    name: "Revocation Other",
    email: `other-${TAG}@test.local`,
    phone: "",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser()); // server.js applies this globally; the refresh cookie is read from req.cookies
  app.use("/api/v1/auth", authRouter);
  app.use((err, req, res, _next) => res.status(500).json({ success: false, message: err.message }));

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  if (skip) return;
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

test("control: a freshly issued access token is accepted", { skip }, async () => {
  const token = await login(users.main.email);
  const me = await call("GET", "/auth/me", { token });
  assert.equal(me.status, 200);
  assert.equal(String(me.body.user?._id ?? me.body._id ?? ""), String(users.main._id));
});

test("change-password revokes the old access token; refresh issues a working new one", { skip }, async () => {
  const oldToken = await login(users.main.email);
  const changed = await call("POST", "/auth/change-password", {
    token: oldToken,
    body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD },
  });
  assert.equal(changed.status, 200, `change-password failed: ${changed.status} ${JSON.stringify(changed.body)}`);

  const stale = await call("GET", "/auth/me", { token: oldToken });
  assert.equal(stale.status, 401, "old access token must be refused after a password change");
  assert.match(stale.body.message, /revoked/i);

  const refreshed = await call("POST", "/auth/refresh", { cookie: refreshCookieFrom(changed.setCookie) });
  assert.equal(refreshed.status, 200, `refresh failed: ${refreshed.status}`);
  const fresh = await call("GET", "/auth/me", { token: refreshed.body.token });
  assert.equal(fresh.status, 200, "token issued after the change must work");
  users.afterChange = refreshed.body.token;
});

test("logout-all revokes the access token and does not affect another user", { skip }, async () => {
  const otherToken = await login(users.other.email);
  const mainToken = await login(users.main.email, NEW_PASSWORD);
  assert.equal((await call("GET", "/auth/me", { token: mainToken })).status, 200);

  const out = await call("POST", "/auth/logout-all", { token: mainToken });
  assert.equal(out.status, 200);

  assert.equal((await call("GET", "/auth/me", { token: mainToken })).status, 401, "logged-out-everywhere token must be refused");
  assert.equal((await call("GET", "/auth/me", { token: otherToken })).status, 200, "another user's session must be unaffected");

  const next = await login(users.main.email, NEW_PASSWORD);
  assert.equal((await call("GET", "/auth/me", { token: next })).status, 200, "signing in again must work");
});

test("reset-password revokes an access token issued before the reset", { skip }, async () => {
  const beforeReset = await login(users.other.email);
  const raw = crypto.randomBytes(32).toString("hex");
  await User.updateOne(
    { _id: users.other._id },
    { $set: { passwordResetTokenHash: hashSecret(raw), passwordResetExpires: new Date(Date.now() + 600000) } }
  );

  const reset = await call("POST", "/auth/reset-password", {
    body: { token: raw, password: NEW_PASSWORD, confirmPassword: NEW_PASSWORD },
  });
  assert.equal(reset.status, 200, `reset failed: ${reset.status} ${JSON.stringify(reset.body)}`);

  assert.equal((await call("GET", "/auth/me", { token: beforeReset })).status, 401, "pre-reset token must be refused");
  const afterReset = await login(users.other.email, NEW_PASSWORD);
  assert.equal((await call("GET", "/auth/me", { token: afterReset })).status, 200);
});

test("two simultaneous password resets with one link have exactly one winner", { skip }, async () => {
  const raw = crypto.randomBytes(32).toString("hex");
  await User.updateOne({ _id: users.other._id }, { $set: {
    passwordResetTokenHash: hashSecret(raw), passwordResetExpires: new Date(Date.now() + 600000),
  } });
  const responses = await Promise.all(["First-change-123", "Second-change-123"].map(password =>
    call("POST", "/auth/reset-password", { body: { token: raw, password, confirmPassword: password } })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
});
