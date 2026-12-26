import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { getWorkerEarnings } from "../services/earnings.service.js";
import { computeCommissionBreakdown } from "../utils/money.js";

/**
 * ============================================================
 * WORKER EARNINGS — arithmetic against payment records (Phase 5)
 * ============================================================
 * The earnings summary is computed from Payment records with paymentStatus "paid". This test
 * writes known payments (each with the commission breakdown the production code computes), then
 * checks the summary against hand-summed values, the conservation rule gross = earnings + commission,
 * and the exclusions (pending, failed, refunded, other workers).
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping earnings arithmetic tests" : false;
const RATE = 10; // matches the default PLATFORM_COMMISSION_PERCENT

// The earnings query uses one $group with several $sum accumulators. The local MongoDB stand-in
// (FerretDB) returns 0 for every accumulator after the first in such a group (verified with a minimal
// probe: two $sum accumulators give [833, 0]). Real MongoDB computes them. The total-checking tests
// are therefore gated behind MONGO_AGGREGATION_TESTS=1 and are NOT verified in the stand-in environment.
const aggSkip =
  process.env.MONGO_AGGREGATION_TESTS === "1"
    ? false
    : "Multi-accumulator $group is unreliable on the local stand-in. Set MONGO_AGGREGATION_TESTS=1 on real MongoDB.";
const TAG = `p5e-${Date.now()}`;
let customer;
let worker;
let otherWorker;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function payment({ owner, amount, method, status }) {
  const booking = await Booking.create({
    user: customer._id,
    worker: owner._id,
    category: "electrician",
    description: "earnings test",
    address: "Earnings Address Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "completed",
    price: amount,
  });
  const b = computeCommissionBreakdown(amount, RATE);
  return Payment.create({
    booking: booking._id,
    user: customer._id,
    worker: owner._id,
    amount,
    currency: "INR",
    paymentMethod: method,
    paymentStatus: status,
    commissionRate: RATE,
    commissionAmount: b.commissionAmount,
    workerAmount: b.workerAmount,
    commissionStatus: method === "cash" ? "due" : "not_applicable",
  });
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  customer = await User.create({ name: "Earnings Customer", email: `e-c-${TAG}@test.local`, phone: "", password: "password123", role: "user", isVerified: true });
  worker = await User.create({ name: "Earnings Worker", email: `e-w-${TAG}@test.local`, phone: "", password: "password123", role: "worker", isVerified: true, workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true } });
  otherWorker = await User.create({ name: "Other Worker", email: `e-o-${TAG}@test.local`, phone: "", password: "password123", role: "worker", isVerified: true, workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true } });

  // Counted: paid online 500, paid cash 333 (odd amount to exercise rounding).
  await payment({ owner: worker, amount: 500, method: "online", status: "paid" });
  await payment({ owner: worker, amount: 333, method: "cash", status: "paid" });
  // Not counted for this worker: pending, failed, refunded.
  await payment({ owner: worker, amount: 200, method: "cash", status: "pending" });
  await payment({ owner: worker, amount: 400, method: "online", status: "failed" });
  await payment({ owner: worker, amount: 150, method: "online", status: "refunded" });
  // Another worker's paid payment must not leak into this worker's totals.
  await payment({ owner: otherWorker, amount: 1000, method: "online", status: "paid" });
});

after(async () => {
  if (skip) return;
  try {
    await mongoose.connection.db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

test("summary totals equal the hand-summed paid payments for this worker only", { skip: skip || aggSkip }, async () => {
  const a = computeCommissionBreakdown(500, RATE);
  const b = computeCommissionBreakdown(333, RATE);
  const summary = await getWorkerEarnings(String(worker._id));
  assert.equal(summary.paidJobs, 2);
  assert.equal(summary.totalGross, 833);
  assert.equal(summary.totalCommission, Math.round((a.commissionAmount + b.commissionAmount) * 100) / 100);
  assert.equal(summary.totalEarnings, Math.round((a.workerAmount + b.workerAmount) * 100) / 100);
});

test("conservation: gross equals worker earnings plus platform commission", { skip: skip || aggSkip }, async () => {
  const summary = await getWorkerEarnings(String(worker._id));
  assert.equal(Math.round((summary.totalEarnings + summary.totalCommission) * 100) / 100, summary.totalGross);
});

test("the summary agrees with the stored payment records it reads", { skip: skip || aggSkip }, async () => {
  const stored = await Payment.find({ worker: worker._id, paymentStatus: "paid" }).lean();
  const storedEarnings = Math.round(stored.reduce((s, p) => s + p.workerAmount, 0) * 100) / 100;
  const summary = await getWorkerEarnings(String(worker._id));
  assert.equal(summary.totalEarnings, storedEarnings);
});

test("an worker with no paid payments gets zeros, not an error", { skip }, async () => {
  const empty = await User.create({ name: "No Earnings", email: `e-n-${TAG}@test.local`, phone: "", password: "password123", role: "worker", isVerified: true, workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true } });
  const summary = await getWorkerEarnings(String(empty._id));
  assert.deepEqual(summary, { totalGross: 0, totalCommission: 0, totalEarnings: 0, paidJobs: 0 });
});
