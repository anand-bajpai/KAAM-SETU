import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import {
  acceptBooking,
  rejectBooking,
  startBooking,
  completeBooking,
} from "../controllers/booking.controller.js";
import { cancelBookingAsAdmin, assignWorkerToBooking } from "../services/adminBooking.service.js";

/**
 * ============================================================
 * BOOKING STATE RACE REGRESSION — real database
 * ============================================================
 * Each test reproduces a lost-update / stale-authorization race by
 * deterministic interleaving rather than timing:
 *
 *   1. the actor's request reads the booking (authorization check),
 *   2. a competing write commits (reassignment / completion),
 *   3. the first request then performs its write.
 *
 * Step 1 is simulated by handing the controller a stale snapshot for
 * exactly ONE read of Booking.findById; step 2 is a direct DB update.
 * Requires MONGO_TEST_URI (dedicated test DB; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping booking race tests" : false;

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
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

// A thenable that behaves like a Mongoose query (supports .populate/.select
// chaining) and resolves to a previously loaded snapshot.
// Captures next(err) so a downstream failure (e.g. a DB error on an unrelated
// write) is asserted on the database state instead of aborting the test.
function captureNext(res) {
  return (err) => {
    res.statusCode = res.statusCode ?? 500;
    res.error = err;
  };
}

function staleQuery(snapshot) {
  const q = {
    populate() {
      return q;
    },
    select() {
      return q;
    },
    then(resolve, reject) {
      return Promise.resolve(snapshot).then(resolve, reject);
    },
  };
  return q;
}

const realFindById = Booking.findById.bind(Booking);

/** Makes the NEXT single Booking.findById call return `snapshot`. */
function stubNextFindById(snapshot) {
  let used = false;
  return mock.method(Booking, "findById", (...args) => {
    if (!used) {
      used = true;
      return staleQuery(snapshot);
    }
    return realFindById(...args);
  });
}

let customer;
let workerA;
let workerB;
let admin;

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const stamp = Date.now();
  const make = (name, role, extra = {}) =>
    User.create({
      name,
      email: `${name.replace(/\s+/g, "-").toLowerCase()}-${stamp}@test.local`,
      phone: "",
      password: "password123",
      role,
      isVerified: true,
      ...extra,
    });

  customer = await make("Race Customer", "user");
  workerA = await make("Race Worker A", "worker", {
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });
  workerB = await make("Race Worker B", "worker", {
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });
  admin = await make("Race Admin", "admin", {
    adminProfile: { managedCities: ["Ghaziabad"], permissions: ["manage_bookings", "verify_workers"] },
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

afterEach(() => {
  mock.restoreAll();
});

async function newBooking(fields) {
  return Booking.create({
    user: customer._id,
    worker: workerA._id,
    category: "electrician",
    description: "race test",
    address: "Sector 2, Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    ...fields,
  });
}

// ------------------------------------------------------------
// Stale worker actions after reassignment
// ------------------------------------------------------------

test("reassignment: old worker cannot accept a booking they no longer hold", { skip }, async () => {
  const booking = await newBooking({ status: "pending" });
  const staleSnapshot = await realFindById(booking._id); // W-A loads it (pending, worker A)

  // Admin reassigns to worker B and that write commits first.
  await Booking.updateOne({ _id: booking._id }, { $set: { worker: workerB._id } });

  stubNextFindById(staleSnapshot);
  const res = fakeRes();
  await acceptBooking({ user: workerA, params: { id: String(booking._id) }, body: {} }, res, captureNext(res));

  const after = await Booking.findById(booking._id);
  assert.notEqual(res.statusCode, 200, "stale worker's accept must not succeed");
  assert.equal(after.status, "pending", "booking must stay pending");
  assert.equal(String(after.worker), String(workerB._id), "booking must stay with the new worker");
});

test("reassignment: old worker cannot reject a booking they no longer hold", { skip }, async () => {
  const booking = await newBooking({ status: "pending" });
  const staleSnapshot = await realFindById(booking._id);
  await Booking.updateOne({ _id: booking._id }, { $set: { worker: workerB._id } });

  stubNextFindById(staleSnapshot);
  const res = fakeRes();
  await rejectBooking({ user: workerA, params: { id: String(booking._id) }, body: {} }, res, captureNext(res));

  const after = await Booking.findById(booking._id);
  assert.notEqual(res.statusCode, 200);
  assert.equal(after.status, "pending");
  assert.equal(String(after.worker), String(workerB._id));
});

test("reassignment: old worker cannot start a job they no longer hold", { skip }, async () => {
  const booking = await newBooking({ status: "accepted" });
  const staleSnapshot = await realFindById(booking._id);
  await Booking.updateOne({ _id: booking._id }, { $set: { worker: workerB._id } });

  stubNextFindById(staleSnapshot);
  const res = fakeRes();
  await startBooking({ user: workerA, params: { id: String(booking._id) }, body: {} }, res, captureNext(res));

  const after = await Booking.findById(booking._id);
  assert.notEqual(res.statusCode, 200);
  assert.equal(after.status, "accepted");
});

test("reassignment: old worker cannot complete a job they no longer hold", { skip }, async () => {
  const booking = await newBooking({ status: "in_progress", price: 500 });
  const staleSnapshot = await realFindById(booking._id);
  await Booking.updateOne({ _id: booking._id }, { $set: { worker: workerB._id } });

  stubNextFindById(staleSnapshot);
  const res = fakeRes();
  await completeBooking({ user: workerA, params: { id: String(booking._id) }, body: {} }, res, captureNext(res));

  const after = await Booking.findById(booking._id);
  assert.notEqual(res.statusCode, 200);
  assert.equal(after.status, "in_progress");
});

test("control: the current assigned worker can still accept normally", { skip }, async () => {
  const booking = await newBooking({ status: "pending" });
  const res = fakeRes();
  await acceptBooking({ user: workerA, params: { id: String(booking._id) }, body: {} }, res, captureNext(res));
  assert.equal(res.statusCode, 200);
  assert.equal((await Booking.findById(booking._id)).status, "accepted");
});

// ------------------------------------------------------------
// Admin cancel / assign must not overwrite a concurrent transition
// ------------------------------------------------------------

test("admin cancel: must not overwrite a booking completed after the admin loaded it", { skip }, async () => {
  const booking = await newBooking({ status: "in_progress", price: 500 });
  const staleSnapshot = await realFindById(booking._id); // admin loads (in_progress)

  // Worker completes the job, and that commits first.
  await Booking.updateOne(
    { _id: booking._id },
    { $set: { status: "completed", price: 500, completedAt: new Date() } }
  );

  stubNextFindById(staleSnapshot);
  await assert.rejects(
    () => cancelBookingAsAdmin(admin, String(booking._id), "late cancel"),
    (err) => err.status === 409,
    "cancel must be refused once the job is completed"
  );

  const after = await Booking.findById(booking._id);
  assert.equal(after.status, "completed", "completed job must not be overwritten to cancelled");
});

test("admin assign: must not reassign a booking that changed state after the admin loaded it", { skip }, async () => {
  const booking = await newBooking({ status: "accepted", worker: workerA._id });
  const staleSnapshot = await realFindById(booking._id);

  // Worker starts the job, and that commits first.
  await Booking.updateOne({ _id: booking._id }, { $set: { status: "in_progress" } });

  stubNextFindById(staleSnapshot);
  await assert.rejects(
    () => assignWorkerToBooking(admin, String(booking._id), String(workerB._id)),
    (err) => err.status === 409,
    "assignment must be refused when the booking moved on"
  );

  const after = await Booking.findById(booking._id);
  assert.equal(after.status, "in_progress");
  assert.equal(String(after.worker), String(workerA._id), "worker must not change under a live job");
});

test("control: admin can still cancel a pending booking", { skip }, async () => {
  const booking = await newBooking({ status: "pending" });
  const updated = await cancelBookingAsAdmin(admin, String(booking._id), "ops");
  assert.equal(updated.status, "cancelled");
  assert.equal((await Booking.findById(booking._id)).status, "cancelled");
});
