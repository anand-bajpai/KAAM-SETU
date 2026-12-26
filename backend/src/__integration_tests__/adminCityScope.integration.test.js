import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import * as bookingController from "../controllers/booking.controller.js";
import * as workerController from "../controllers/worker.controller.js";
import { getAdminBookings } from "../services/adminBooking.service.js";

/**
 * ============================================================
 * ADMIN CITY-SCOPE REGRESSION — real database
 * ============================================================
 * Confirms that an admin whose managedCities is ["Ghaziabad"] can
 * never see Delhi data, no matter what ?city= / ?search= they send.
 *
 * Requires MONGO_TEST_URI pointing at a DEDICATED test database.
 * It deliberately ignores MONGO_URI so these tests can never touch
 * the database the application runs against. The database name must
 * contain "test" or the suite refuses to run, and it is dropped at
 * the end of the run. Skipped (not failed) when MONGO_TEST_URI is
 * unset, matching the Redis integration suite.
 * ============================================================
 */

// These scope tests do not depend on secondary indexes. Automatic index
// builds are disabled for this test process only, because some local
// Mongo-compatible test servers (e.g. FerretDB) do not support the
// 2dsphere index declared on User. Real MongoDB (CI / staging) is unaffected
// by this file and still builds indexes normally everywhere else.
mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI
  ? "MONGO_TEST_URI is not set — skipping admin city-scope integration tests"
  : false;

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(
      `Refusing to run: MONGO_TEST_URI database name "${dbName}" must contain "test".`
    );
  }
  return dbName;
}

let admin;
let superAdmin;
let gzbBooking;
let delhiBooking;
let delhiWorker;

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const stamp = Date.now();
  const customer = await User.create({
    name: "Scope Customer",
    email: `customer-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "user",
    isVerified: true,
  });

  const gzbWorker = await User.create({
    name: "Ghaziabad Worker",
    email: `worker-gzb-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: {
      categories: ["electrician"],
      city: "Ghaziabad",
      verificationStatus: "approved",
      isAvailable: true,
    },
  });

  delhiWorker = await User.create({
    name: "Delhi Worker",
    email: `worker-del-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: {
      categories: ["electrician"],
      city: "Delhi",
      verificationStatus: "approved",
      isAvailable: true,
    },
  });

  admin = await User.create({
    name: "Ghaziabad Admin",
    email: `admin-gzb-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "admin",
    isVerified: true,
    adminProfile: {
      managedCities: ["Ghaziabad"],
      permissions: ["manage_bookings", "manage_workers", "verify_workers"],
    },
  });

  superAdmin = await User.create({
    name: "Platform Super Admin",
    email: `super-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "super_admin",
    isVerified: true,
  });

  gzbBooking = await Booking.create({
    user: customer._id,
    worker: gzbWorker._id,
    category: "electrician",
    description: "in-scope",
    address: "Sector 1, Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
  });

  delhiBooking = await Booking.create({
    user: customer._id,
    worker: delhiWorker._id,
    category: "electrician",
    description: "out-of-scope",
    address: "Connaught Place, Delhi",
    city: "Delhi",
    scheduledFor: new Date(Date.now() + 86400000),
  });
});

after(async () => {
  if (skip) return;
  try {
    await mongoose.connection.db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

// ------------------------------------------------------------
// GET /api/v1/bookings  (booking.controller.js#listAllBookings)
// ------------------------------------------------------------

test("bookings list: in-scope admin sees only managed-city bookings", { skip }, async () => {
  const res = fakeRes();
  await bookingController.listAllBookings({ user: admin, query: {} }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  const cities = new Set(res.body.bookings.map((b) => b.city));
  assert.deepEqual([...cities], ["Ghaziabad"]);
});

test("bookings list: ?city=Delhi from a Ghaziabad-only admin returns no Delhi bookings", { skip }, async () => {
  const res = fakeRes();
  await bookingController.listAllBookings({ user: admin, query: { city: "Delhi" } }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  const ids = res.body.bookings.map((b) => String(b._id));
  assert.equal(ids.includes(String(delhiBooking._id)), false, "Delhi booking leaked to out-of-scope admin");
  assert.equal(res.body.bookings.length, 0);
});

test("bookings list: super_admin may still filter to any city", { skip }, async () => {
  const res = fakeRes();
  await bookingController.listAllBookings({ user: superAdmin, query: { city: "Delhi" } }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.bookings.map((b) => b.city), ["Delhi"]);
});

// ------------------------------------------------------------
// GET /api/v1/admin/bookings  (adminBooking.service.js#getAdminBookings)
// ------------------------------------------------------------

test("admin bookings: in-scope admin sees managed-city bookings", { skip }, async () => {
  const { bookings } = await getAdminBookings(admin, {});
  assert.deepEqual([...new Set(bookings.map((b) => b.city))], ["Ghaziabad"]);
});

test("admin bookings: ?city=Delhi from a Ghaziabad-only admin returns nothing", { skip }, async () => {
  const { bookings, pagination } = await getAdminBookings(admin, { city: "Delhi" });
  assert.equal(bookings.length, 0, "city query parameter widened the admin's scope");
  assert.equal(pagination.total, 0);
});

test("admin bookings: searching an out-of-scope booking id returns nothing", { skip }, async () => {
  const { bookings } = await getAdminBookings(admin, { search: String(delhiBooking._id) });
  assert.equal(bookings.length, 0, "out-of-scope booking returned by id search");
});

test("admin bookings: searching an in-scope booking id still works", { skip }, async () => {
  const { bookings } = await getAdminBookings(admin, { search: String(gzbBooking._id) });
  assert.equal(bookings.length, 1);
  assert.equal(String(bookings[0]._id), String(gzbBooking._id));
});

test("admin bookings: super_admin can find an out-of-scope booking by id", { skip }, async () => {
  const { bookings } = await getAdminBookings(superAdmin, { search: String(delhiBooking._id) });
  assert.equal(bookings.length, 1);
});

// ------------------------------------------------------------
// GET /api/v1/workers  (worker.controller.js#listWorkers)
// ------------------------------------------------------------

test("workers list: ?city=Delhi from a Ghaziabad-only admin returns no Delhi workers", { skip }, async () => {
  const res = fakeRes();
  await workerController.listWorkers({ user: admin, query: { city: "Delhi" } }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  const ids = res.body.workers.map((w) => String(w._id));
  assert.equal(ids.includes(String(delhiWorker._id)), false, "Delhi worker leaked to out-of-scope admin");
});

test("workers list: in-scope admin still sees own-city workers", { skip }, async () => {
  const res = fakeRes();
  await workerController.listWorkers({ user: admin, query: {} }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.workers.length >= 1);
  for (const w of res.body.workers) {
    assert.equal(w.workerProfile.city, "Ghaziabad");
  }
});
