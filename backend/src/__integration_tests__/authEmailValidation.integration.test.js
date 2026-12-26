import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { OAuth2Client } from "google-auth-library";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Category from "../models/Category.js";
import authRouter from "../routes/auth.routes.js";

/**
 * ============================================================
 * ACCOUNT CREATION — email recipient validation over real HTTP
 * ============================================================
 * Phase 3 (dependency/mail hardening): a registration or staff-creation request whose
 * email is not exactly one ordinary address must be refused with 400, and must not
 * create an account. Valid requests still succeed.
 *
 * The registration limiter allows 10 new accounts per hour per IP, so this suite makes
 * only a handful of requests. The malformed-address matrix is covered without HTTP in
 * utils/__tests__/emailAddress.unit.test.js.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping account email validation tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p3-${Date.now()}`;
const HOST = "example.com";
let server;
let baseUrl;
let adminToken;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function post(path, body, token) {
  const headers = { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const admin = await User.create({
    name: "Email Test Admin",
    email: `admin-${TAG}@${HOST}`,
    phone: "",
    password: "password123",
    role: "admin",
    isVerified: true,
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_users", "manage_workers"] },
  });
  adminToken = jwt.sign({ id: String(admin._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });

  // Worker registration validates categories against active catalogue entries.
  await Category.create({ name: "Electrician", slug: "electrician", createdBy: admin._id, isActive: true });

  const app = express();
  app.use(express.json());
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

test("registration: a multi-recipient email is refused with 400 and creates no account", { skip }, async () => {
  const victim = `victim-${TAG}@${HOST}`;
  const attacker = `attacker-${TAG}@${HOST}`;
  const res = await post("/auth/register", {
    name: "Injected Recipient",
    email: `${victim},${attacker}`,
    phone: "9876543210",
    password: "password123",
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.message, "Please provide a valid email address");
  // Anchored to the victim prefix: the setup admin also carries TAG in its address.
  assert.equal(await User.countDocuments({ email: { $regex: `^victim-${TAG}` } }), 0, "no account may be created");
});

test("registration: a valid email still creates a verified-pending account (201)", { skip }, async () => {
  const email = `Student.${TAG}+one@${HOST}`;
  const res = await post("/auth/register", {
    name: "Valid Customer",
    email,
    phone: "9876500001",
    password: "password123",
  });
  assert.equal(res.status, 201, `unexpected ${res.status}: ${JSON.stringify(res.body)}`);
  const stored = await User.findOne({ email: email.toLowerCase() });
  assert.ok(stored, "account must be stored with the normalised address");
  assert.equal(stored.role, "user");
});

test("worker registration: a multi-recipient email is refused with 400 and creates no account", { skip }, async () => {
  const res = await post("/auth/register-worker", {
    name: "Injected Worker",
    email: `worker-${TAG}@${HOST},other-${TAG}@${HOST}`,
    phone: "9876500002",
    password: "password123",
    categories: ["electrician"],
    experience: 3,
    city: "Ghaziabad",
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.message, "Please provide a valid email address");
  assert.equal(await User.countDocuments({ role: "worker", email: { $regex: TAG } }), 0);
});

test("staff creation: a multi-recipient email is refused with 400 and creates no account", { skip }, async () => {
  const res = await post(
    "/auth/staff",
    {
      role: "user",
      name: "Injected Staff",
      email: `staff-${TAG}@${HOST};x-${TAG}@${HOST}`,
      phone: "9876500003",
      password: "password123",
    },
    adminToken
  );
  assert.equal(res.status, 400);
  assert.equal(res.body.message, "Please provide a valid email address");
  assert.equal(await User.countDocuments({ email: { $regex: `staff-${TAG}` } }), 0);
});

test("Google signup creates one customer and repeat sign-in returns the same account", { skip }, async t => {
  const original = process.env.GOOGLE_CLIENT_ID;
  t.after(() => {
    if (original === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = original;
  });
  const options = async () => (await fetch(baseUrl + "/auth/options")).json();
  process.env.GOOGLE_CLIENT_ID = "not-a-web-client-id";
  assert.equal((await options()).googleClientId, "");
  const clientId = "123-test.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_ID = clientId;
  const methods = await options();
  assert.equal(methods.google, true);
  assert.equal(methods.googleClientId, clientId);

  const email = "google-" + TAG + "@" + HOST;
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({ audience, idToken }) => {
    assert.equal(audience, clientId);
    assert.equal(idToken, "local-test-credential");
    return { getPayload: () => ({ sub: "test-google-id", name: "Test Customer", email, email_verified: true }) };
  });
  const signIn = () => post("/auth/google", { credential: "local-test-credential" });
  const first = await signIn();
  assert.equal(first.status, 201);
  assert.equal(first.body.user.role, "user");
  assert.equal(first.body.user.email, email);
  const second = await signIn();
  assert.equal(second.status, 200);
  assert.equal(second.body.user.email, email);
  assert.equal(await User.countDocuments({ email }), 1);
});
