import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import bookingRouter from "../routes/booking.routes.js";

/**
 * ============================================================
 * BOOKING DETAIL — who may read one booking (Phase 3)
 * ============================================================
 * Covers two gaps from earlier phases:
 *   - an admin without manage_bookings could read booking detail inside their city
 *     (Phase 19 R1); the list endpoint already required the permission;
 *   - a customer requesting another customer's booking (matrix item 8, untested).
 * Expected outcomes: owner 200, other customer 404 (no existence leak), assigned worker
 * 200, admin with manage_bookings in city 200, admin without it 403, admin outside city
 * 403, super_admin 200.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping booking detail access tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

const TAG = `p3b-${Date.now()}`;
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

async function get(path, token) {
  const res = await fetch(`${baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const make = (label, role, extra = {}) =>
    User.create({
      name: label,
      email: `${label.replace(/\s+/g, "-").toLowerCase()}-${TAG}@test.local`,
      phone: "",
      password: "password123",
      role,
      isVerified: true,
      ...extra,
    });

  const owner = await make("Detail Owner", "user");
  const otherCustomer = await make("Detail Other Customer", "user");
  const worker = await make("Detail Worker", "worker", {
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });
  const adminBookings = await make("Detail Admin Bookings", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_bookings"] },
  });
  const adminVerifyOnly = await make("Detail Admin Verify Only", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["verify_workers"] },
  });
  const adminOutsideCity = await make("Detail Admin Delhi", "admin", {
    adminProfile: { managedCities: ["Delhi"], permissions: ["manage_bookings"] },
  });
  const superAdmin = await make("Detail Super Admin", "super_admin");

  const booking = await Booking.create({
    user: owner._id,
    worker: worker._id,
    category: "electrician",
    description: "detail access test",
    address: "Detail Address Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "accepted",
    price: 500,
  });

  ids.booking = booking._id;
  const sign = (u) => jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });
  tokens.owner = sign(owner);
  tokens.otherCustomer = sign(otherCustomer);
  tokens.worker = sign(worker);
  tokens.adminBookings = sign(adminBookings);
  tokens.adminVerifyOnly = sign(adminVerifyOnly);
  tokens.adminOutsideCity = sign(adminOutsideCity);
  tokens.superAdmin = sign(superAdmin);

  const app = express();
  app.use(express.json());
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

test("owner customer reads their own booking (200)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.owner);
  assert.equal(r.status, 200);
  assert.equal(String(r.body.booking._id), String(ids.booking));
});

test("another customer cannot read the booking; response is 404, not 403 (no existence leak)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.otherCustomer);
  assert.equal(r.status, 404);
  assert.equal(r.body.booking, undefined);
});

test("assigned worker reads the booking (200)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.worker);
  assert.equal(r.status, 200);
});

test("admin with manage_bookings in the city reads the booking (200)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.adminBookings);
  assert.equal(r.status, 200);
});

test("admin in the city WITHOUT manage_bookings is denied (403, named permission)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.adminVerifyOnly);
  assert.equal(r.status, 403);
  assert.match(r.body.message, /manage_bookings/);
  assert.equal(r.body.booking, undefined, "denied response must not contain the booking");
});

test("admin with manage_bookings outside the managed city is denied (403)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.adminOutsideCity);
  assert.equal(r.status, 403);
});

test("super_admin reads any booking (200)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`, tokens.superAdmin);
  assert.equal(r.status, 200);
});

test("unauthenticated request is rejected (401)", { skip }, async () => {
  const r = await get(`/bookings/${ids.booking}`);
  assert.equal(r.status, 401);
});
