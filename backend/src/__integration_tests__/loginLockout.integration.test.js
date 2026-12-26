import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import authRouter from "../routes/auth.routes.js";

/**
 * ============================================================
 * ACCOUNT LOCKOUT — repeated failed sign-ins over HTTP (Phase 3)
 * ============================================================
 * Five consecutive wrong passwords lock the account for 15 minutes. While locked, even the
 * correct password is refused (423) and the password is not checked. A success clears the counter.
 * Other accounts are unaffected.
 *
 * Each test sends from its own source address (trust proxy + X-Forwarded-For), so the per-IP
 * sign-in limiter (20 failed attempts / 15 min) does not couple the tests together. The production
 * server is not changed.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping account lockout tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p3l-${Date.now()}`;
const PASSWORD = "password123";
const WRONG = "wrong-password-000";
let server;
let baseUrl;
let ipCounter = 0;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

/** A fresh source address per test keeps the per-IP limiter out of the way. */
function nextIp() {
  ipCounter += 1;
  return `10.42.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

async function login(email, password, ip) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: JSON.stringify({ email, password }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function newUser(label) {
  return User.create({
    name: `Lockout ${label}`,
    email: `lock-${label}-${TAG}@test.local`,
    phone: "",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const app = express();
  app.set("trust proxy", 1); // lets each test choose its source address via X-Forwarded-For
  app.use(express.json());
  app.use(cookieParser());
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

test("control: a correct password signs in", { skip }, async () => {
  const user = await newUser("control");
  const r = await login(user.email, PASSWORD, nextIp());
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
});

test("five wrong passwords lock the account; the correct password is then refused with 423", { skip }, async () => {
  const user = await newUser("lock");
  const ip = nextIp();
  for (let i = 0; i < 5; i++) {
    const r = await login(user.email, WRONG, ip);
    assert.equal(r.status, 401, `wrong password #${i + 1} should be 401`);
  }
  const locked = await login(user.email, PASSWORD, ip);
  assert.equal(locked.status, 423, "correct password must be refused while locked");
  assert.match(locked.body.message, /Try again in \d+ minute/);
  assert.equal(locked.body.token, undefined);

  const stored = await User.findById(user._id).select("+password lockedUntil failedLoginCount");
  assert.ok(stored.lockedUntil && stored.lockedUntil.getTime() > Date.now(), "lock must be persisted");
});

test("a lock on one account does not affect another account", { skip }, async () => {
  const locked = await newUser("iso-a");
  const other = await newUser("iso-b");
  const ip = nextIp();
  for (let i = 0; i < 5; i++) await login(locked.email, WRONG, ip);
  assert.equal((await login(locked.email, PASSWORD, ip)).status, 423);
  assert.equal((await login(other.email, PASSWORD, ip)).status, 200, "other account must still sign in");
});

test("after the lock expires, the correct password works again and the counter is clear", { skip }, async () => {
  const user = await newUser("expire");
  const ip = nextIp();
  for (let i = 0; i < 5; i++) await login(user.email, WRONG, ip);
  assert.equal((await login(user.email, PASSWORD, ip)).status, 423);

  await User.updateOne({ _id: user._id }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  const r = await login(user.email, PASSWORD, ip);
  assert.equal(r.status, 200);
  const stored = await User.findById(user._id).select("failedLoginCount lockedUntil");
  assert.equal(stored.failedLoginCount, 0);
  assert.equal(stored.lockedUntil, null);
});

test("a successful sign-in clears the failure count before the threshold is reached", { skip }, async () => {
  const user = await newUser("reset");
  const ip = nextIp();
  for (let i = 0; i < 3; i++) assert.equal((await login(user.email, WRONG, ip)).status, 401);
  assert.equal((await login(user.email, PASSWORD, ip)).status, 200, "correct password clears the count");

  // Four more wrong attempts would have been five without the reset: the account must still not be locked.
  for (let i = 0; i < 4; i++) assert.equal((await login(user.email, WRONG, ip)).status, 401, `wrong #${i + 1} after reset`);
  assert.equal((await login(user.email, PASSWORD, ip)).status, 200, "account must not be locked after the reset");
});

test("an unknown address gets the ordinary 401 and creates no lock state", { skip }, async () => {
  const r = await login(`nobody-${TAG}@test.local`, WRONG, nextIp());
  assert.equal(r.status, 401);
  assert.equal(await User.countDocuments({ email: `nobody-${TAG}@test.local` }), 0);
});
