import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Review from "../models/Review.js";
import workerRouter from "../routes/worker.routes.js";
import bookingRouter from "../routes/booking.routes.js";

/**
 * ============================================================
 * ADMIN WORKER ACCESS + WORKER PRIVACY ACROSS ROLES — real HTTP
 * ============================================================
 * Phase 19 finding: GET /api/v1/workers/:id returned a worker's full profile
 * (address, GPS, verification metadata, rejection reason) to any admin inside
 * the city, even without the manage_workers permission that the worker list
 * requires.
 *
 * Phase 18 gap, found while verifying: booking responses populated the
 * assigned worker's full workerProfile for customers, and
 * GET /bookings/eligible-workers returned full profiles and phone numbers of
 * unassigned workers to any customer.
 *
 * Every private value below is a unique sentinel. A leak shows up as the
 * sentinel in the serialized response body, whatever the controller does.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping admin worker access tests" : false;

process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

mongoose.set("autoIndex", false);

const S = {
  address: "SENTINEL-P19-ADDR-5C2E8B71 Hidden Plot",
  lat: "28.6139302",
  lng: "77.4812307",
  verifiedAt: "2024-05-02T08:15:00.000Z",
  rejectionReason: "SENTINEL-P19-REJECT-8A3F1D20 id mismatch",
  bio: "SENTINEL-P19-BIO-2D7B9E44",
  skill: "SENTINEL-P19-SKILL-6E1A0C93",
  experience: 7654321,
  profileImage: "https://res.example.test/SENTINEL-P19-IMG-9B4C2A17.jpg",
  phone: "9000777333",
};

const PUBLIC_KEYS = new Set([
  "categories",
  "city",
  "rating",
  "reviewCount",
  "completedJobs",
  "isAvailable",
  "verificationStatus",
]);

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

function signFor(user) {
  return jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });
}

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : null };
}

/** Sentinel values that must never appear in a response for the given audience. */
const ALL_PRIVATE = [
  S.address,
  S.lat,
  S.lng,
  S.verifiedAt,
  S.rejectionReason,
  S.bio,
  S.skill,
  String(S.experience),
  S.profileImage,
];

function assertNoSensitive(text, label, { includePhone = true } = {}) {
  const found = ALL_PRIVATE.filter((v) => text.includes(v));
  if (includePhone && text.includes(S.phone)) found.push("phone");
  if (text.includes("verifiedBy") || text.includes(String(ids.adminM))) found.push("verifiedBy");
  assert.deepEqual(found, [], `${label}: sensitive values present`);
}

function assertPublicWorkerProfile(worker, label) {
  const keys = Object.keys(worker.workerProfile || {});
  const unexpected = keys.filter((k) => !PUBLIC_KEYS.has(k));
  assert.deepEqual(unexpected, [], `${label}: unexpected workerProfile keys ${unexpected.join(", ")}`);
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const stamp = Date.now();
  const make = (label, role, extra = {}) =>
    User.create({
      name: label,
      email: `${label.replace(/\s+/g, "-").toLowerCase()}-${stamp}@test.local`,
      phone: "",
      password: "password123",
      role,
      isVerified: true,
      ...extra,
    });

  // Admins. Permissions are distinct so each case isolates one grant.
  const adminM = await make("Access Admin Manage", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_workers", "manage_bookings"] },
  });
  const adminN = await make("Access Admin Verify Only", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["verify_workers"] },
  });
  const adminO = await make("Access Admin Bookings Only", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_bookings"] },
  });
  const adminX = await make("Access Admin Delhi", "admin", {
    adminProfile: { managedCities: ["Delhi"], permissions: ["manage_workers", "manage_bookings"] },
  });
  const superS = await make("Access Super Admin", "super_admin");
  ids.adminM = adminM._id;

  const customer = await make("Access Customer", "user");

  // Approved, available, Ghaziabad electrician — carries every sentinel.
  const w1 = await make("Access Worker Approved", "worker", {
    phone: S.phone,
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "approved",
      isAvailable: true,
      rating: 4.6,
      reviewCount: 4,
      completedJobs: 9,
      address: S.address,
      location: { type: "Point", coordinates: [Number(S.lng), Number(S.lat)] },
      verifiedBy: adminM._id,
      verifiedAt: new Date(S.verifiedAt),
      rejectionReason: S.rejectionReason,
      bio: S.bio,
      skills: [S.skill],
      experience: S.experience,
      profileImage: S.profileImage,
    },
  });

  // Pending, Ghaziabad — private profile with a rejection reason.
  const w2 = await make("Access Worker Pending", "worker", {
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "pending",
      isAvailable: false,
      address: "Pending Worker Private Address",
      rejectionReason: "SENTINEL-P19-OWN-REJECT-0C9D7E31 documents incomplete",
    },
  });

  // Approved, Delhi — outside the Ghaziabad-scoped admins.
  const w3 = await make("Access Worker Delhi", "worker", {
    workerProfile: { categories: ["electrician"], city: "Delhi", verificationStatus: "approved", isAvailable: true },
  });

  // Booking that links the customer to W1.
  const booking = await Booking.create({
    user: customer._id,
    worker: w1._id,
    category: "electrician",
    description: "access test",
    address: "Customer Address Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "accepted",
    price: 500,
  });

  ids.w1 = w1._id;
  ids.w2 = w2._id;
  ids.w3 = w3._id;
  ids.booking = booking._id;

  tokens.adminM = signFor(adminM);
  tokens.adminN = signFor(adminN);
  tokens.adminO = signFor(adminO);
  tokens.adminX = signFor(adminX);
  tokens.superS = signFor(superS);
  tokens.customer = signFor(customer);
  tokens.w1 = signFor(w1);
  tokens.w2 = signFor(w2);

  const app = express();
  app.use(express.json());
  app.use("/api/v1/workers", workerRouter);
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

// ------------------------------------------------------------
// 1. Admin WITH manage_workers, in city: authorized staff access
// ------------------------------------------------------------

test("1. admin with manage_workers reads an in-city worker's staff profile", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w1}`, { token: tokens.adminM });
  assert.equal(r.status, 200);
  assert.equal(r.body.worker.workerProfile.address, S.address, "authorized staff view must keep the staff fields");
});

test("1b. admin with manage_workers can still list workers (unchanged route)", { skip }, async () => {
  const r = await call("GET", "/workers", { token: tokens.adminM });
  assert.equal(r.status, 200);
  assert.ok(r.body.workers.some((w) => String(w._id) === String(ids.w1)));
});

// ------------------------------------------------------------
// 2. Admin WITHOUT manage_workers: denied sensitive data
// ------------------------------------------------------------

test("2a. admin without manage_workers gets only public fields for an approved in-city worker", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w1}`, { token: tokens.adminN });
  assert.equal(r.status, 200);
  assertPublicWorkerProfile(r.body.worker, "admin without manage_workers");
  assertNoSensitive(r.text, "admin without manage_workers, approved worker");
});

test("2b. admin without manage_workers is denied a pending worker's profile (403)", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w2}`, { token: tokens.adminN });
  assert.equal(r.status, 403);
  assert.match(r.body.message, /manage_workers/);
  assertNoSensitive(r.text, "403 response body");
  assert.equal(r.text.includes("SENTINEL-P19-OWN-REJECT"), false);
});

test("2c. admin without manage_workers cannot list workers (route guard unchanged)", { skip }, async () => {
  const r = await call("GET", "/workers", { token: tokens.adminN });
  assert.equal(r.status, 403);
});

test("2d. admin without manage_workers cannot read worker stats (route guard unchanged)", { skip }, async () => {
  const r = await call("GET", "/workers/stats", { token: tokens.adminN });
  assert.equal(r.status, 403);
});

// ------------------------------------------------------------
// 3. Admin city scope
// ------------------------------------------------------------

test("3a. admin with manage_workers cannot read a worker outside the managed city (403)", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w3}`, { token: tokens.adminM });
  assert.equal(r.status, 403);
  assert.equal(r.text.includes(S.address), false);
});

test("3b. admin in another city without manage_workers is refused for the Ghaziabad worker (403)", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w1}`, { token: tokens.adminX });
  assert.equal(r.status, 403);
  assertNoSensitive(r.text, "out-of-city admin 403 body");
});

// ------------------------------------------------------------
// 4. super_admin: unrestricted, per the centralised policy
// ------------------------------------------------------------

test("4a. super_admin reads a pending worker's full profile", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w2}`, { token: tokens.superS });
  assert.equal(r.status, 200);
  assert.equal(r.body.worker.workerProfile.address, "Pending Worker Private Address");
});

test("4b. super_admin reads a worker outside any managed city", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w3}`, { token: tokens.superS });
  assert.equal(r.status, 200);
});

// ------------------------------------------------------------
// 5. Customers and workers gain no admin privilege
// ------------------------------------------------------------

test("5a. customer gets only public fields for an approved worker", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w1}`, { token: tokens.customer });
  assert.equal(r.status, 200);
  assertPublicWorkerProfile(r.body.worker, "customer");
  assertNoSensitive(r.text, "customer detail");
});

test("5b. customer cannot see a pending worker (404, existence not disclosed)", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w2}`, { token: tokens.customer });
  assert.equal(r.status, 404);
});

test("5c. customer cannot reach admin worker routes", { skip }, async () => {
  assert.equal((await call("GET", "/workers", { token: tokens.customer })).status, 403);
  assert.equal((await call("GET", "/workers/stats", { token: tokens.customer })).status, 403);
  assert.equal(
    (await call("PATCH", `/workers/${ids.w2}/verify`, { token: tokens.customer, body: { status: "approved" } })).status,
    403
  );
});

test("5d. worker cannot read another worker's profile or reach admin routes", { skip }, async () => {
  const other = await call("GET", `/workers/${ids.w1}`, { token: tokens.w2 });
  assert.equal(other.status, 403);
  assert.equal(other.text.includes(S.address), false);
  assert.equal((await call("GET", "/workers", { token: tokens.w2 })).status, 403);
});

test("5e. unauthenticated detail request is rejected (401)", { skip }, async () => {
  assert.equal((await call("GET", `/workers/${ids.w1}`)).status, 401);
});

// ------------------------------------------------------------
// 6. Worker self-view is unchanged
// ------------------------------------------------------------

test("6a. worker sees their own profile, including their own rejection reason", { skip }, async () => {
  const r = await call("GET", `/workers/${ids.w2}`, { token: tokens.w2 });
  assert.equal(r.status, 200);
  assert.ok(r.text.includes("SENTINEL-P19-OWN-REJECT-0C9D7E31"), "own rejection reason must stay visible");
  assert.equal(r.body.worker.workerProfile.address, "Pending Worker Private Address");
});

// ------------------------------------------------------------
// 7. Public responses remain privacy-safe (Phase 18 regression guard)
// ------------------------------------------------------------

test("7a. public listing exposes no sensitive value and only public keys", { skip }, async () => {
  const r = await call("GET", "/workers/public?city=Ghaziabad");
  assert.equal(r.status, 200);
  assert.ok(r.body.workers.length >= 1);
  assertNoSensitive(r.text, "GET /workers/public");
  for (const w of r.body.workers) assertPublicWorkerProfile(w, "public listing");
});

// Same documented FerretDB limitation as workerPrivacy.integration.test.js:
// the local stand-in does not implement $avg inside $group. Only the rating
// aggregation is stubbed; the worker-field assertions are unaffected.
afterEach(() => mock.restoreAll());

test("7b. public profile exposes no sensitive value", { skip }, async () => {
  mock.method(Review, "aggregate", async () => []);
  const r = await call("GET", `/workers/profile/${ids.w1}`);
  assert.equal(r.status, 200);
  assertNoSensitive(r.text, "GET /workers/profile/:id");
});

// ------------------------------------------------------------
// Booking responses that embed the worker (Phase 18 completion)
// ------------------------------------------------------------

test("8a. customer's booking history: worker has no address, GPS, verification or reason, but keeps the phone the booking UI shows", { skip }, async () => {
  const r = await call("GET", "/bookings/my", { token: tokens.customer });
  assert.equal(r.status, 200);
  assertNoSensitive(r.text, "GET /bookings/my", { includePhone: false });
  const w = r.body.bookings[0].worker;
  assert.equal(w.name, "Access Worker Approved");
  assert.equal(w.phone, S.phone, "booking parties keep the contact phone the UI displays");
  assertPublicWorkerProfile(w, "booking worker");
});

test("8b. customer's booking detail: same restriction", { skip }, async () => {
  const r = await call("GET", `/bookings/${ids.booking}`, { token: tokens.customer });
  assert.equal(r.status, 200);
  assertNoSensitive(r.text, "GET /bookings/:id customer", { includePhone: false });
  assert.equal(r.body.booking.worker.phone, S.phone);
});

test("8c. eligible-workers (customer): no full profile and no phone for unassigned workers", { skip }, async () => {
  const r = await call("GET", "/bookings/eligible-workers?category=electrician&city=Ghaziabad", { token: tokens.customer });
  assert.equal(r.status, 200);
  assert.ok(r.body.workers.length >= 1);
  assertNoSensitive(r.text, "GET /bookings/eligible-workers");
  for (const w of r.body.workers) {
    assert.equal(Object.prototype.hasOwnProperty.call(w, "phone"), false, "phone of an unassigned worker must not be sent");
    assertPublicWorkerProfile(w, "eligible worker");
  }
});

test("8d. eligible-workers is still usable: name, rating and completed jobs remain for the picker", { skip }, async () => {
  const r = await call("GET", "/bookings/eligible-workers?category=electrician&city=Ghaziabad", { token: tokens.customer });
  const w = r.body.workers.find((x) => String(x._id) === String(ids.w1));
  assert.ok(w, "approved available electrician must be listed");
  assert.equal(w.name, "Access Worker Approved");
  assert.equal(w.workerProfile.rating, 4.6);
  assert.equal(w.workerProfile.completedJobs, 9);
});

test("8e. admin booking list: admin without manage_workers gets no worker address or GPS", { skip }, async () => {
  const r = await call("GET", "/bookings", { token: tokens.adminO });
  assert.equal(r.status, 200);
  assertNoSensitive(r.text, "GET /bookings (admin without manage_workers)", { includePhone: false });
});

test("8f. admin booking detail: admin without manage_workers gets no worker address or GPS", { skip }, async () => {
  const r = await call("GET", `/bookings/${ids.booking}`, { token: tokens.adminO });
  assert.equal(r.status, 200);
  assertNoSensitive(r.text, "GET /bookings/:id (admin without manage_workers)", { includePhone: false });
});

test("8g. admin with manage_workers keeps the staff worker view on booking detail (unchanged)", { skip }, async () => {
  const r = await call("GET", `/bookings/${ids.booking}`, { token: tokens.adminM });
  assert.equal(r.status, 200);
  assert.equal(r.body.booking.worker.workerProfile.address, S.address);
});

test("8h. customers cannot use admin booking listing or eligible-workers as admins", { skip }, async () => {
  assert.equal((await call("GET", "/bookings", { token: tokens.customer })).status, 403);
  assert.equal((await call("GET", "/bookings/eligible-workers?category=electrician&city=Ghaziabad", { token: tokens.adminM })).status, 403);
});
