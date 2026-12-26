import "./support/isolateFromRedis.js";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { verifyPayment } from "../controllers/payment.controller.js";
import { getRazorpayClient } from "../config/razorpay.js";
import paymentRouter from "../routes/payment.routes.js";

/**
 * ============================================================
 * RAZORPAY WEBHOOK — captured amount and currency (Phase 3)
 * ============================================================
 * Before Phase 3, a correctly signed payment.captured event marked the payment paid
 * without comparing the captured amount or currency with the stored payment. The
 * signature proves the event came from Razorpay; it does not prove the amount is the
 * one this server asked for.
 *
 * These tests post real signed bodies through the real payment router and check the
 * resulting database state. The webhook secret is a test-only value set for this
 * process; no real secret is read or printed.
 * Requires MONGO_TEST_URI (dedicated test database; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping webhook amount tests" : false;

// The success path writes the Payment and Booking inside a MongoDB transaction
// (utils/withTransaction.js). The local MongoDB stand-in rejects the driver's
// transaction fields, so those two tests need a real replica set. They are gated
// behind MONGO_TRANSACTION_TESTS=1 and are NOT verified in the stand-in environment.
// The fail-closed tests below do not use a transaction and always run.
const txnSkip =
  process.env.MONGO_TRANSACTION_TESTS === "1"
    ? false
    : "Needs a MongoDB replica set (transactions). Set MONGO_TRANSACTION_TESTS=1 to run.";

const WEBHOOK_SECRET = "test-only-webhook-secret-phase3";
process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;

const TAG = `p3w-${Date.now()}`;
let server;
let baseUrl;
let customer;
let worker;

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

function sign(rawBody, secret = WEBHOOK_SECRET) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

async function sendWebhook(payload, { signature, secret } = {}) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${baseUrl}/payments/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-razorpay-signature": signature ?? sign(raw, secret),
    },
    body: raw,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

let seq = 0;
async function unpaidOnlinePayment(price = 500) {
  seq += 1;
  const booking = await Booking.create({
    user: customer._id,
    worker: worker._id,
    category: "electrician",
    description: "webhook amount test",
    address: "Test Address Ghaziabad",
    city: "Ghaziabad",
    scheduledFor: new Date(Date.now() + 86400000),
    status: "completed",
    price,
    paymentStatus: "processing",
  });
  const payment = await Payment.create({
    booking: booking._id,
    user: customer._id,
    worker: worker._id,
    amount: price,
    currency: "INR",
    paymentMethod: "online",
    paymentStatus: "processing",
    gatewayOrderId: `order_${TAG}_${seq}`,
  });
  return { booking, payment };
}

function capturedEvent(payment, overrides = {}) {
  return {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: `pay_${TAG}_${seq}`,
          order_id: payment.gatewayOrderId,
          amount: Math.round(payment.amount * 100),
          currency: "INR",
          status: "captured",
          ...overrides,
        },
      },
    },
  };
}

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
  customer = await User.create({
    name: "Webhook Customer",
    email: `wh-cust-${TAG}@test.local`,
    phone: "",
    password: "password123",
    role: "user",
    isVerified: true,
  });
  worker = await User.create({
    name: "Webhook Worker",
    email: `wh-worker-${TAG}@test.local`,
    phone: "",
    password: "password123",
    role: "worker",
    isVerified: true,
    workerProfile: { categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true },
  });

  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use("/api/v1/payments", paymentRouter);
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

test("webhook: a correctly signed capture with the stored amount and currency marks the payment paid", { skip: skip || txnSkip }, async () => {
  const { booking, payment } = await unpaidOnlinePayment(500);
  const res = await sendWebhook(capturedEvent(payment));
  assert.equal(res.status, 200);
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "paid");
  assert.equal((await Booking.findById(booking._id)).paymentStatus, "paid");
});

test("webhook: a signed capture for a different amount is NOT marked paid", { skip }, async () => {
  const { booking, payment } = await unpaidOnlinePayment(500);
  const res = await sendWebhook(capturedEvent(payment, { amount: 49999 })); // one paisa short
  assert.equal(res.status, 200, "acknowledged so the gateway does not retry");
  const stored = await Payment.findById(payment._id);
  assert.notEqual(stored.paymentStatus, "paid", "amount mismatch must not mark the payment paid");
  assert.equal(stored.paymentStatus, "failed");
  assert.equal(stored.statusReason, "gateway_amount_mismatch");
  assert.equal((await Booking.findById(booking._id)).paymentStatus, "processing", "booking must not change");
});

test("webhook: a signed capture in a different currency is NOT marked paid", { skip }, async () => {
  const { payment } = await unpaidOnlinePayment(500);
  const res = await sendWebhook(capturedEvent(payment, { currency: "USD" }));
  assert.equal(res.status, 200);
  const stored = await Payment.findById(payment._id);
  assert.equal(stored.paymentStatus, "failed");
  assert.equal(stored.statusReason, "gateway_amount_mismatch");
});

test("webhook: a signed capture with no amount is NOT marked paid (fail closed)", { skip }, async () => {
  const { payment } = await unpaidOnlinePayment(500);
  const event = capturedEvent(payment);
  delete event.payload.payment.entity.amount;
  const res = await sendWebhook(event);
  assert.equal(res.status, 200);
  assert.notEqual((await Payment.findById(payment._id)).paymentStatus, "paid");
});

test("webhook: a bad signature is refused and nothing changes", { skip }, async () => {
  const { payment } = await unpaidOnlinePayment(500);
  const res = await sendWebhook(capturedEvent(payment), { secret: "not-the-webhook-secret" });
  assert.equal(res.status, 400);
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "processing");
});

test("webhook: a payment already paid stays paid and a replayed capture changes nothing", { skip: skip || txnSkip }, async () => {
  const { payment } = await unpaidOnlinePayment(500);
  assert.equal((await sendWebhook(capturedEvent(payment))).status, 200);
  const first = await Payment.findById(payment._id);
  assert.equal(first.paymentStatus, "paid");
  assert.equal((await sendWebhook(capturedEvent(payment))).status, 200);
  const second = await Payment.findById(payment._id);
  assert.equal(second.paymentStatus, "paid");
  assert.equal(String(second.paidAt), String(first.paidAt), "replay must not rewrite the paid record");
});

test("webhook: missing currency cannot be assumed to be INR", { skip }, async () => {
  const { payment } = await unpaidOnlinePayment();
  await sendWebhook(capturedEvent(payment, { currency: undefined }));
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "failed");
});

test("webhook: parallel captures commit one commission and one success notification", { skip: skip || txnSkip }, async () => {
  const { payment } = await unpaidOnlinePayment();
  const event = capturedEvent(payment);
  const results = await Promise.all(Array.from({ length: 6 }, () => sendWebhook(event)));
  assert.ok(results.every(r => r.status === 200));
  const paid = await Payment.findById(payment._id);
  assert.equal(paid.paymentStatus, "paid");
  assert.equal(paid.commissionAmount + paid.workerAmount, payment.amount);
  const notifications = mongoose.connection.collection("notifications");
  const filter = { "data.paymentId": payment._id, type: "payment_success" };
  for (let i = 0; i < 40 && !(await notifications.countDocuments(filter)); i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(await notifications.countDocuments(filter), 1);
});

test("webhook: a failed attempt can be followed by capture, later failures cannot downgrade it", { skip: skip || txnSkip }, async () => {
  const { payment, booking } = await unpaidOnlinePayment();
  const failure = capturedEvent(payment, { status: "failed", id: "pay_attempt_one" });
  failure.event = "payment.failed";
  assert.equal((await sendWebhook(failure)).status, 200);
  assert.equal((await Booking.findById(booking._id)).paymentStatus, "failed");
  assert.equal((await sendWebhook(capturedEvent(payment))).status, 200);
  await sendWebhook(failure);
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "paid");
  assert.equal((await Booking.findById(booking._id)).paymentStatus, "paid");
});

test("webhook: a replaced order cannot overwrite the active booking payment", { skip: skip || txnSkip }, async () => {
  const { payment, booking } = await unpaidOnlinePayment();
  const active = new mongoose.Types.ObjectId();
  await Booking.updateOne({ _id: booking._id }, { $set: { paymentId: active } });
  await sendWebhook(capturedEvent(payment));
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "processing");
  assert.equal(String((await Booking.findById(booking._id)).paymentId), String(active));
});


test("checkout waits for a matching capture and tolerates webhook replay", { skip: skip || txnSkip }, async t => {
  process.env.RAZORPAY_KEY_ID = "rzp_test_local";
  process.env.RAZORPAY_KEY_SECRET = crypto.randomBytes(24).toString("hex");
  const { booking, payment } = await unpaidOnlinePayment(520);
  const event = capturedEvent(payment);
  const entity = event.payload.payment.entity;
  let response = { ...entity, status: "authorized" };
  const fetchPayment = t.mock.method(getRazorpayClient().payments, "fetch", async () => response);
  async function checkout() {
    const req = {
      user: customer,
      headers: {},
      body: {
        paymentId: String(payment._id),
        razorpay_order_id: entity.order_id,
        razorpay_payment_id: entity.id,
        razorpay_signature: sign(entity.order_id + "|" + entity.id, process.env.RAZORPAY_KEY_SECRET),
      },
    };
    const res = {
      status(code) { this.code = code; return this; },
      json(data) { this.body = data; return this; },
    };
    await verifyPayment(req, res, error => { throw error; });
    return res;
  }
  assert.equal((await checkout()).code, 409);
  response = { ...entity, amount: entity.amount + 1 };
  assert.equal((await checkout()).code, 409);
  assert.equal((await Payment.findById(payment._id)).paymentStatus, "processing");
  response = entity;
  const confirmed = await checkout();
  assert.equal(confirmed.code, 200);
  assert.equal(confirmed.body.payment.paymentStatus, "paid");
  assert.equal((await checkout()).code, 200);
  assert.equal(fetchPayment.mock.callCount(), 3);
  assert.equal((await sendWebhook(event)).status, 200);
  const saved = await Payment.findById(payment._id);
  assert.equal(saved.transactionId, entity.id);
  assert.equal(saved.workerAmount + saved.commissionAmount, 520);
  assert.equal((await Booking.findById(booking._id)).paymentStatus, "paid");
});
