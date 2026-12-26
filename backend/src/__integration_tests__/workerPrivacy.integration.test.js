import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Review from "../models/Review.js";
import workerRouter from "../routes/worker.routes.js";

/**
 * ============================================================
 * WORKER PRIVACY — serialized HTTP responses, real database
 * ============================================================
 * Phase 17 confirmed that the public worker listing and the customer
 * branch of the worker detail endpoint returned each approved worker's
 * home address, GPS location, verifiedBy, verifiedAt and rejectionReason.
 *
 * These tests start the REAL worker router (with the real protect and
 * authorize middleware) on a local port and assert against the raw JSON
 * text of each response. Every private field carries a unique sentinel
 * value, so a leak shows up as the sentinel appearing in the response,
 * whatever the controller's internals look like.
 *
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping worker privacy tests" : false;

// Test-only signing secret for this process. It is generated per run and is
// never read from any .env file.
process.env.JWT_SECRET = process.env.JWT_SECRET || `test-only-${Date.now()}-${Math.random()}`;

mongoose.set("autoIndex", false);

const SENTINEL = {
  address: "SENTINEL-ADDR-7F3A9C21 Plot Nine Hidden Lane",
  lat: "28.6139391",
  lng: "77.4812349",
  verifiedAt: "2024-03-17T10:20:30.000Z",
  rejectionReason: "SENTINEL-REJECT-4A6C8E90 document mismatch",
  bio: "SENTINEL-BIO-5B2D7E10",
  skill: "SENTINEL-SKILL-9C4E1A77",
  experience: 8675309,
  profileImage: "https://res.example.test/SENTINEL-IMG-2E8F4B3D.jpg",
  email: "sentinel-email-1d9f@test.local",
  phone: "9000111222",
};

const PUBLIC_WORKER_PROFILE_KEYS = new Set([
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

async function call(path, { token } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${baseUrl}${path}`, { headers });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : null };
}

/** Asserts none of the sentinel values appear anywhere in the serialized response. */
function assertNoPrivateFields(text, label) {
  const leaked = [
    SENTINEL.address,
    SENTINEL.lat,
    SENTINEL.lng,
    SENTINEL.verifiedAt,
    SENTINEL.rejectionReason,
    SENTINEL.bio,
    SENTINEL.skill,
    String(SENTINEL.experience),
    SENTINEL.profileImage,
    SENTINEL.email,
    SENTINEL.phone,
    "verifiedBy",
    String(ids.admin),
  ].filter((value) => text.includes(value));
  assert.deepEqual(leaked, [], `${label}: private values present in serialized response`);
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

  const admin = await make("Privacy Admin", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_workers", "verify_workers"] },
  });
  ids.admin = admin._id;

  const customer = await make("Privacy Customer", "user");
  const outsider = await make("Privacy Outsider", "user");

  // Approved, available, Ghaziabad — carries every private sentinel.
  const publicWorker = await make("Privacy Public Worker", "worker", {
    email: SENTINEL.email,
    phone: SENTINEL.phone,
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "approved",
      isAvailable: true,
      rating: 4.5,
      reviewCount: 3,
      completedJobs: 12,
      address: SENTINEL.address,
      location: { type: "Point", coordinates: [Number(SENTINEL.lng), Number(SENTINEL.lat)] },
      verifiedBy: admin._id,
      verifiedAt: new Date(SENTINEL.verifiedAt),
      rejectionReason: SENTINEL.rejectionReason,
      bio: SENTINEL.bio,
      skills: [SENTINEL.skill],
      experience: SENTINEL.experience,
      profileImage: SENTINEL.profileImage,
    },
  });
  ids.publicWorker = publicWorker._id;

  // Second approved, available worker in the same city (for pagination).
  const secondWorker = await make("Privacy Second Worker", "worker", {
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "approved",
      isAvailable: true,
      rating: 4.0,
      completedJobs: 5,
      address: "Second Worker Address",
    },
  });
  ids.secondWorker = secondWorker._id;

  // Approved but unavailable — must not appear in public listings.
  const unavailable = await make("Privacy Unavailable Worker", "worker", {
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: false },
  });
  ids.unavailable = unavailable._id;

  // Approved, available, but in another city — for city filtering.
  const delhiWorker = await make("Privacy Delhi Worker", "worker", {
    workerProfile: { categories: ["electrician"], city: "Delhi", verificationStatus: "approved", isAvailable: true },
  });
  ids.delhiWorker = delhiWorker._id;

  // Pending worker with a rejection reason — only the worker themselves may read it.
  const pendingWorker = await make("Privacy Pending Worker", "worker", {
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "pending",
      isAvailable: false,
      rejectionReason: "SENTINEL-OWN-REJECT-6D1B0F55 documents incomplete",
      address: "Pending Worker Address",
    },
  });
  ids.pendingWorker = pendingWorker._id;

  // A second worker, to prove a worker cannot read another worker's private profile.
  const otherWorker = await make("Privacy Other Worker", "worker", {
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });
  ids.otherWorker = otherWorker._id;

  tokens.admin = signFor(admin);
  tokens.customer = signFor(customer);
  tokens.outsider = signFor(outsider);
  tokens.publicWorker = signFor(publicWorker);
  tokens.pendingWorker = signFor(pendingWorker);
  tokens.otherWorker = signFor(otherWorker);

  const app = express();
  app.use(express.json());
  app.use("/api/v1/workers", workerRouter);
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
// Unauthenticated public listing
// ------------------------------------------------------------

test("public listing: unauthenticated response contains no private worker field", { skip }, async () => {
  const r = await call("/workers/public");
  assert.equal(r.status, 200);
  assertNoPrivateFields(r.text, "GET /workers/public");
});

test("public listing: each worker exposes only the approved public fields", { skip }, async () => {
  const r = await call("/workers/public");
  assert.equal(r.status, 200);
  assert.ok(r.body.workers.length >= 2, "expected approved, available workers");
  for (const w of r.body.workers) {
    const topKeys = Object.keys(w).filter((k) => k !== "__v");
    assert.deepEqual(
      topKeys.filter((k) => !["_id", "name", "workerProfile"].includes(k)),
      [],
      "unexpected top-level keys in public worker"
    );
    const profileKeys = Object.keys(w.workerProfile);
    const unexpected = profileKeys.filter((k) => !PUBLIC_WORKER_PROFILE_KEYS.has(k));
    assert.deepEqual(unexpected, [], `unexpected workerProfile keys: ${unexpected.join(", ")}`);
  }
});

test("public listing: approved public fields remain available for discovery", { skip }, async () => {
  const r = await call("/workers/public?city=Ghaziabad&category=electrician");
  assert.equal(r.status, 200);
  const w = r.body.workers.find((x) => String(x._id) === String(ids.publicWorker));
  assert.ok(w, "approved available worker must be listed");
  assert.equal(w.name, "Privacy Public Worker");
  assert.deepEqual(w.workerProfile.categories, ["electrician"]);
  assert.equal(w.workerProfile.city, "Ghaziabad");
  assert.equal(w.workerProfile.rating, 4.5);
  assert.equal(w.workerProfile.reviewCount, 3);
  assert.equal(w.workerProfile.completedJobs, 12);
  assert.equal(w.workerProfile.isAvailable, true);
  assert.equal(w.workerProfile.verificationStatus, "approved");
  // Exact field set, not just "no extras": a silently dropped public field fails too.
  assert.deepEqual(
    Object.keys(w.workerProfile).sort(),
    [...PUBLIC_WORKER_PROFILE_KEYS].sort(),
    "public workerProfile key set changed"
  );
});

test("public listing: unavailable, pending and other-city workers are excluded", { skip }, async () => {
  const r = await call("/workers/public?city=Ghaziabad");
  const listed = new Set(r.body.workers.map((w) => String(w._id)));
  assert.equal(listed.has(String(ids.unavailable)), false, "unavailable worker listed");
  assert.equal(listed.has(String(ids.pendingWorker)), false, "pending worker listed");
  assert.equal(listed.has(String(ids.delhiWorker)), false, "Delhi worker listed under Ghaziabad filter");
});

test("public listing: city filter still narrows results", { skip }, async () => {
  const r = await call("/workers/public?city=Delhi");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.workers.map((w) => String(w._id)), [String(ids.delhiWorker)]);
});

// ------------------------------------------------------------
// Public discovery endpoints (already safe — must stay safe)
// ------------------------------------------------------------

// FerretDB (the local MongoDB stand-in) does not implement $avg inside $group,
// which getWorkerRatingSummary uses. Real MongoDB supports it. This test
// stubs ONLY that aggregation to an empty result so the worker-field privacy
// assertions can run here; the rating math itself is not under test.
afterEach(() => mock.restoreAll());

test("public profile: GET /workers/profile/:id exposes no private field", { skip }, async () => {
  mock.method(Review, "aggregate", async () => []);
  const r = await call(`/workers/profile/${ids.publicWorker}`);
  assert.equal(r.status, 200);
  assertNoPrivateFields(r.text, "GET /workers/profile/:id");
});

test("search: GET /workers/search exposes no private field and keeps pagination", { skip }, async () => {
  const r = await call("/workers/search?city=Ghaziabad&limit=1&page=1");
  assert.equal(r.status, 200);
  assertNoPrivateFields(r.text, "GET /workers/search");
  assert.equal(r.body.workers.length, 1);
  assert.equal(r.body.pagination.limit, 1);
  assert.ok(r.body.pagination.total >= 2, "search must count all matching public workers");
});

test("search: second page returns the next worker, not a repeat", { skip }, async () => {
  const first = await call("/workers/search?city=Ghaziabad&sort=recent&limit=1&page=1");
  const second = await call("/workers/search?city=Ghaziabad&sort=recent&limit=1&page=2");
  assert.equal(second.status, 200);
  assert.equal(second.body.workers.length, 1);
  assert.notEqual(String(first.body.workers[0].id), String(second.body.workers[0].id));
});

test("match: GET /workers/match exposes no private field", { skip }, async () => {
  const r = await call("/workers/match?category=electrician&city=Ghaziabad");
  assert.equal(r.status, 200);
  // Non-vacuity: an empty result would pass the privacy check trivially.
  assert.ok(r.body.workers.length >= 1, "match must return at least one approved worker");
  assertNoPrivateFields(r.text, "GET /workers/match");
});

// ------------------------------------------------------------
// Worker detail: GET /workers/:id
// ------------------------------------------------------------

test("customer detail: approved worker profile exposes no private field", { skip }, async () => {
  const r = await call(`/workers/${ids.publicWorker}`, { token: tokens.customer });
  assert.equal(r.status, 200);
  assertNoPrivateFields(r.text, "customer GET /workers/:id");
  const unexpected = Object.keys(r.body.worker.workerProfile).filter((k) => !PUBLIC_WORKER_PROFILE_KEYS.has(k));
  assert.deepEqual(unexpected, [], `unexpected workerProfile keys: ${unexpected.join(", ")}`);
  assert.deepEqual(
    Object.keys(r.body.worker.workerProfile).sort(),
    [...PUBLIC_WORKER_PROFILE_KEYS].sort(),
    "customer detail workerProfile key set changed"
  );
});

test("customer detail: a pending worker is not visible to a customer", { skip }, async () => {
  const r = await call(`/workers/${ids.pendingWorker}`, { token: tokens.customer });
  assert.equal(r.status, 404);
});

test("unauthenticated detail request is rejected", { skip }, async () => {
  const r = await call(`/workers/${ids.publicWorker}`);
  assert.equal(r.status, 401);
});

test("worker self-view: a worker can still read their own rejection reason", { skip }, async () => {
  const r = await call(`/workers/${ids.pendingWorker}`, { token: tokens.pendingWorker });
  assert.equal(r.status, 200);
  assert.ok(r.text.includes("SENTINEL-OWN-REJECT-6D1B0F55"), "own rejectionReason must remain visible to the worker");
});

test("worker isolation: a worker cannot read another worker's profile", { skip }, async () => {
  const r = await call(`/workers/${ids.publicWorker}`, { token: tokens.otherWorker });
  assert.equal(r.status, 403);
  assert.equal(r.text.includes(SENTINEL.address), false, "403 response must not contain profile data");
});

test("outsider customer cannot read a pending worker's private profile", { skip }, async () => {
  const r = await call(`/workers/${ids.pendingWorker}`, { token: tokens.outsider });
  assert.equal(r.status, 404);
  assert.equal(r.text.includes("SENTINEL-OWN-REJECT"), false);
});

test("staff: admin in managed city still receives the full staff profile (unchanged)", { skip }, async () => {
  const r = await call(`/workers/${ids.publicWorker}`, { token: tokens.admin });
  assert.equal(r.status, 200);
  assert.equal(r.body.worker.workerProfile.address, SENTINEL.address, "staff view must keep existing fields");
});
