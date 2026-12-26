import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Review from "../models/Review.js";
import { createReview } from "../services/review.service.js";

/**
 * ============================================================
 * REVIEW CREATION — derived rating failure (Phase 4)
 * ============================================================
 * createReview saves the review, then recalculates the worker's rating with an aggregation.
 * If that aggregation fails, the saved review must still succeed. Before the fix the failure was
 * thrown to the customer after the review was stored, so the customer saw an error and a retry
 * was then refused as a duplicate.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping review resilience tests" : false;
const TAG = `p4r-${Date.now()}`;
let customer;
let worker;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

async function completedBooking() {
  return Booking.create({
    user: customer._id,
    worker: worker._id,
    category: "electrician",
    description: "review test",
    address: "Review Address Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "completed",
    price: 500,
  });
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  customer = await User.create({ name: "Review Customer", email: `rev-c-${TAG}@test.local`, phone: "", password: "password123", role: "user", isVerified: true });
  worker = await User.create({
    name: "Review Worker",
    email: `rev-w-${TAG}@test.local`,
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

afterEach(() => mock.restoreAll());

test("a failed rating recalculation does not fail a saved review", { skip }, async () => {
  const booking = await completedBooking();
  mock.method(Review, "aggregate", async () => {
    throw new Error("simulated aggregation failure");
  });
  const review = await createReview({ actingUser: customer, bookingId: String(booking._id), rating: 4, comment: "Good work" });
  assert.ok(review, "the review must be returned to the customer");
  assert.equal(await Review.countDocuments({ booking: booking._id }), 1, "the review must be stored exactly once");
});

test("a successful recalculation updates the worker's rating and count", { skip }, async () => {
  const booking = await completedBooking();
  mock.method(Review, "aggregate", async () => [{ _id: worker._id, avgRating: 4.2, count: 5 }]);
  await createReview({ actingUser: customer, bookingId: String(booking._id), rating: 4, comment: "" });
  const updated = await User.findById(worker._id).select("workerProfile.rating workerProfile.reviewCount");
  assert.equal(updated.workerProfile.rating, 4.2);
  assert.equal(updated.workerProfile.reviewCount, 5);
});

test("a second review for the same booking is still refused (duplicate protection)", { skip }, async () => {
  const booking = await completedBooking();
  mock.method(Review, "aggregate", async () => []);
  await createReview({ actingUser: customer, bookingId: String(booking._id), rating: 5, comment: "" });
  await assert.rejects(
    () => createReview({ actingUser: customer, bookingId: String(booking._id), rating: 5, comment: "" }),
    (err) => err.status === 409
  );
});
