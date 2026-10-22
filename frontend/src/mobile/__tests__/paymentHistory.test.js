import test from "node:test";
import assert from "node:assert/strict";
import { hasPaymentRecord } from "../paymentHistory.js";

test("a fresh pending request with no amount is not a payment", () => {
  assert.equal(hasPaymentRecord({ status: "pending", paymentStatus: "pending" }), false);
});

test("a cancelled request that never had a payment is not listed", () => {
  assert.equal(hasPaymentRecord({ status: "cancelled", paymentStatus: "pending", totalAmount: undefined }), false);
});

test("a booking with a payment amount is listed, even while the payment is pending", () => {
  assert.equal(hasPaymentRecord({ status: "completed", paymentStatus: "pending", totalAmount: 450 }), true);
});

test("a paid booking is listed", () => {
  assert.equal(hasPaymentRecord({ status: "completed", paymentStatus: "paid", totalAmount: 450 }), true);
});

test("failed and refunded payments are listed", () => {
  assert.equal(hasPaymentRecord({ paymentStatus: "failed" }), true);
  assert.equal(hasPaymentRecord({ paymentStatus: "refunded" }), true);
});

test("missing booking or missing status is not a payment", () => {
  assert.equal(hasPaymentRecord(null), false);
  assert.equal(hasPaymentRecord({}), false);
});
