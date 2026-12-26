import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import bookingRouter from "../routes/booking.routes.js";

/**
 * ============================================================
 * WORKER VIEW OF A REQUEST — customer address and phone (Phase 5)
 * ============================================================
 * A worker must not see the customer's full address or phone for a request they have not
 * accepted. The address is needed once the job is accepted (accepted, in_progress, completed).
 * Cancelled and rejected requests do not expose it either. Customer and admin views are unchanged.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping worker request privacy tests" : false;
process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p5w-${Date.now()}`;
const ADDRESS = "SENTINEL-P5-ADDRESS 12 Customer Lane Ghaziabad";
const PHONE = "9000444555";
let server;
let baseUrl;
const ids = {};
const tokens = {};

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function call(method, path, token, body) {
  const headers = { "X-Requested-With": "XMLHttpRequest" };
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  const customer = await User.create({ name: "Request Customer", email: `rq-c-${TAG}@test.local`, phone: PHONE, password: "password123", role: "user", isVerified: true });
  const worker = await User.create({
    name: "Request Worker",
    email: `rq-w-${TAG}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });
  const make = (status) =>
    Booking.create({
      user: customer._id,
      worker: worker._id,
      category: "electrician",
      description: "privacy request",
      address: ADDRESS,
      city: "Ghaziabad",
      scheduledFor: new Date(Date.now() + 86400000),
      status,
      price: 300,
    });
  ids.pending = (await make("pending"))._id;
  ids.cancelled = (await make("cancelled"))._id;
  ids.accepted = (await make("accepted"))._id;
  tokens.worker = jwt.sign({ id: String(worker._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });
  tokens.customer = jwt.sign({ id: String(customer._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/v1/bookings", bookingRouter);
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

function find(list, id) {
  return list.find((b) => String(b._id) === String(id));
}

test("assigned list: a pending request hides the customer's address and phone from the worker", { skip }, async () => {
  const r = await call("GET", "/bookings/assigned", tokens.worker);
  assert.equal(r.status, 200);
  const pending = find(r.body.bookings, ids.pending);
  assert.ok(pending, "pending request must be listed");
  assert.equal(pending.address, undefined, "address of an unaccepted request must not be sent");
  assert.equal(pending.user?.phone, undefined, "phone of an unaccepted request must not be sent");
  assert.equal(pending.addressVisible, false);
});

test("assigned list: a cancelled request does not expose the address", { skip }, async () => {
  const r = await call("GET", "/bookings/assigned", tokens.worker);
  const cancelled = find(r.body.bookings, ids.cancelled);
  assert.ok(cancelled);
  assert.equal(cancelled.address, undefined, "cancelled request must not expose the address");
  assert.equal(cancelled.addressVisible, false);
});

test("assigned list: an accepted job shows the address the worker needs", { skip }, async () => {
  const r = await call("GET", "/bookings/assigned", tokens.worker);
  const accepted = find(r.body.bookings, ids.accepted);
  assert.equal(accepted.address, ADDRESS);
  assert.equal(accepted.addressVisible, true);
});

test("worker booking detail: a pending request hides the address", { skip }, async () => {
  const r = await call("GET", `/bookings/${ids.pending}`, tokens.worker);
  assert.equal(r.status, 200);
  assert.equal(r.text.includes(ADDRESS), false, "pending request detail must not expose the address");
  assert.equal(r.text.includes(PHONE), false);
});

test("customer view is unchanged: the customer still sees their own address", { skip }, async () => {
  const r = await call("GET", `/bookings/${ids.pending}`, tokens.customer);
  assert.equal(r.status, 200);
  assert.equal(r.body.booking.address, ADDRESS);
});
