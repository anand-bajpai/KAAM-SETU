import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { createPayment, markCashCollected } from "../controllers/payment.controller.js";

/**
 * ============================================================
 * DUPLICATE IN-FLIGHT PAYMENT GUARD — real database
 * ============================================================
 * Defect: createPayment checked for an in-flight payment and then created
 * one, with nothing making the two steps atomic. A request whose check ran
 * before another request's insert would create a second Payment for the
 * same booking — two chargeable payments and two gateway orders for one job.
 *
 * Reproduction: the losing request's pre-check is served a stale "no payment"
 * answer (one stubbed Payment.findOne read) while the winning payment is
 * already in the database and still in flight.
 *
 * Requires MONGO_TEST_URI (dedicated test DB; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping payment duplicate-guard tests" : false;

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

function staleQuery(snapshot) {
  const q = {
    populate() { return q; },
    select() { return q; },
    sort() { return q; },
    then(resolve, reject) { return Promise.resolve(snapshot).then(resolve, reject); },
  };
  return q;
}

const realPaymentFindOne = Payment.findOne.bind(Payment);

/** Makes the NEXT single Payment.findOne call return `snapshot` (a stale read). */
function stubNextPaymentFindOne(snapshot) {
  let used = false;
  return mock.method(Payment, "findOne", (...args) => {
    if (!used) {
      used = true;
      return staleQuery(snapshot);
    }
    return realPaymentFindOne(...args);
  });
}

let customer;
let worker;
let booking;

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);

  const stamp = Date.now();
  customer = await User.create({
    name: "Payment Customer",
    email: `pay-cust-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "user",
    isVerified: true,
  });
  worker = await User.create({
    name: "Payment Worker",
    email: `pay-worker-${stamp}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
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

afterEach(async () => {
  mock.restoreAll();
  if (skip) return;
  await Payment.deleteMany({});
  await Booking.deleteMany({});
});

async function completedBooking(extra = {}) {
  return Booking.create({
    user: customer._id,
    worker: worker._id,
    category: "electrician",
    description: "payment test",
    address: "Sector 3, Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "completed",
    price: 500,
    ...extra,
  });
}

function fakeReq(bookingId, paymentMethod = "cash") {
  return {
    user: customer,
    body: { bookingId: String(bookingId), paymentMethod },
    headers: {},
    ip: "127.0.0.1",
    requestId: "payment-test",
  };
}

function inFlightCount(bookingId) {
  return Payment.countDocuments({ booking: bookingId, paymentStatus: { $in: ["pending", "processing"] } });
}

test("duplicate guard: a stale pre-check cannot create a second in-flight payment", { skip }, async () => {
  const b = await completedBooking();

  // The winning request has already written its payment and is still in flight.
  await Payment.create({
    booking: b._id,
    user: customer._id,
    worker: worker._id,
    amount: 500,
    currency: "INR",
    paymentMethod: "cash",
    paymentStatus: "pending",
  });
  // ...and still holds the per-booking payment lease.
  await Booking.updateOne({ _id: b._id }, { $set: { paymentLeaseUntil: new Date(Date.now() + 60000) } });

  // The losing request's pre-check reads a stale "no payment" answer.
  stubNextPaymentFindOne(null);

  const res = fakeRes();
  await createPayment(fakeReq(b._id), res, (e) => { throw e; });

  assert.equal(await inFlightCount(b._id), 1, "a second in-flight payment was created for one booking");
  assert.notEqual(res.statusCode, 201, "the losing request must not create a new payment");
});

test("duplicate guard: after the winner releases, a later request reuses its payment", { skip }, async () => {
  const b = await completedBooking();
  const first = await Payment.create({
    booking: b._id,
    user: customer._id,
    worker: worker._id,
    amount: 500,
    currency: "INR",
    paymentMethod: "cash",
    paymentStatus: "pending",
  });
  await Booking.updateOne({ _id: b._id }, { $set: { paymentLeaseUntil: new Date(Date.now() - 1000) } });

  const res = fakeRes();
  await createPayment(fakeReq(b._id), res, (e) => { throw e; });

  assert.equal(res.statusCode, 200);
  assert.equal(String(res.body.payment._id), String(first._id), "must reuse the existing payment");
  assert.equal(await inFlightCount(b._id), 1);
});

test("duplicate guard: a first payment is created and the lease is released", { skip }, async () => {
  const b = await completedBooking();

  const res = fakeRes();
  await createPayment(fakeReq(b._id), res, (e) => { throw e; });

  assert.equal(res.statusCode, 201);
  assert.equal(await inFlightCount(b._id), 1);
  assert.equal((await Booking.findById(b._id)).paymentLeaseUntil, null, "lease must be released after creation");
});

test("duplicate guard: an expired lease from a crashed request does not block payment", { skip }, async () => {
  const b = await completedBooking({ paymentLeaseUntil: new Date(Date.now() - 60000) });

  const res = fakeRes();
  await createPayment(fakeReq(b._id), res, (e) => { throw e; });

  assert.equal(res.statusCode, 201);
  assert.equal(await inFlightCount(b._id), 1);
});

test("duplicate guard: a held lease with no payment yet refuses rather than creating a duplicate", { skip }, async () => {
  const b = await completedBooking({ paymentLeaseUntil: new Date(Date.now() + 60000) });

  const res = fakeRes();
  await createPayment(fakeReq(b._id), res, (e) => { throw e; });

  assert.equal(res.statusCode, 409);
  assert.equal(await inFlightCount(b._id), 0);
});

test("cash: concurrent collections pay one worker once and prevent a new order", { skip }, async () => {
  const b = await completedBooking();
  const order = fakeRes();
  await createPayment(fakeReq(b._id), order, (e) => { throw e; });
  const paymentId = String(order.body.payment._id);
  const results = await Promise.all(Array.from({ length: 4 }, async () => {
    const res = fakeRes();
    await markCashCollected({ ...fakeReq(b._id), params: { paymentId }, user: worker }, res, (e) => { throw e; });
    return res.statusCode;
  }));
  assert.deepEqual(results.sort(), [200, 409, 409, 409]);
  const paid = await Payment.findById(paymentId);
  assert.equal(paid.commissionStatus, "due");
  assert.equal(paid.workerAmount + paid.commissionAmount, b.price);
  assert.equal((await Booking.findById(b._id)).paymentStatus, "paid");
  const retry = fakeRes();
  await createPayment(fakeReq(b._id), retry, (e) => { throw e; });
  assert.equal(retry.statusCode, 409);
  assert.equal(await Payment.countDocuments({ booking: b._id }), 1);
});

test("an online attempt without a gateway order is not returned as a usable checkout", { skip }, async () => {
  const b = await completedBooking();
  await Payment.create({ booking: b._id, user: customer._id, worker: worker._id, amount: b.price,
    paymentMethod: "online", paymentStatus: "pending" });
  const res = fakeRes();
  await createPayment(fakeReq(b._id, "online"), res, (e) => { throw e; });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.order, undefined);
});
