import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { computePayoutAmounts, PayoutError, createPayout, completePayout, cancelPayout } from "../payout.service.js";
import WorkerPayout from "../../models/WorkerPayout.js";
import Payment from "../../models/Payment.js";
import { toCsv } from "../../utils/csv.js";
import { NOTIFICATION_TYPE_VALUES } from "../../constants/socketEvents.js";

const pay = (amount, commission) => ({ amount, commissionAmount: commission, workerAmount: amount - commission });

test("computePayoutAmounts: sums gross/commission/worker and nets to worker share", () => {
  const r = computePayoutAmounts([pay(1000, 100), pay(500, 50)]);
  assert.deepEqual(r, { grossAmount: 1500, commissionAmount: 150, workerAmount: 1350, adjustmentAmount: 0, netAmount: 1350 });
});

test("computePayoutAmounts: adjustment reduces net", () => {
  assert.equal(computePayoutAmounts([pay(1000, 100)], 50).netAmount, 850);
});

test("computePayoutAmounts: adjustment above worker share is rejected (no negative payout)", () => {
  assert.throws(() => computePayoutAmounts([pay(100, 10)], 90.01), PayoutError);
});

test("computePayoutAmounts: negative / NaN adjustment rejected", () => {
  assert.throws(() => computePayoutAmounts([pay(100, 10)], -1), PayoutError);
  assert.throws(() => computePayoutAmounts([pay(100, 10)], "abc"), PayoutError);
});

test("computePayoutAmounts: no float drift on paise amounts", () => {
  const r = computePayoutAmounts([pay(0.3, 0.1), pay(0.6, 0.2)]);
  assert.equal(r.workerAmount, 0.6);
  assert.equal(r.grossAmount, 0.9);
});

test("createPayout validates input before touching the database", async () => {
  const actor = { _id: new mongoose.Types.ObjectId(), role: "super_admin" };
  await assert.rejects(() => createPayout(actor, {}), /Invalid workerId/);
  await assert.rejects(() => createPayout(actor, { workerId: "nope" }), /Invalid workerId/);
  const w = String(new mongoose.Types.ObjectId());
  await assert.rejects(() => createPayout(actor, { workerId: w, paymentIds: [] }), /paymentIds/);
  await assert.rejects(() => createPayout(actor, { workerId: w, paymentIds: ["x"] }), /paymentIds/);
  await assert.rejects(() => createPayout(actor, { workerId: w, adjustmentAmount: -5 }), /non-negative/);
  await assert.rejects(() => createPayout(actor, { workerId: w, adjustmentAmount: 5 }), /adjustmentReason/);
});

test("completePayout requires a real transfer reference and a valid id", async () => {
  const actor = { _id: new mongoose.Types.ObjectId(), role: "super_admin" };
  await assert.rejects(() => completePayout(actor, "x", { reference: "" }), /reference/);
  await assert.rejects(() => completePayout(actor, "x", { reference: "UTR12345" }), /Invalid payoutId/);
  await assert.rejects(() => cancelPayout(actor, "x", {}), /Invalid payoutId/);
});

test("WorkerPayout schema: net cannot be negative, worker/createdBy required", () => {
  const bad = new WorkerPayout({ paymentCount: 1, grossAmount: 1, commissionAmount: 0, workerAmount: 1, netAmount: -1 });
  const err = bad.validateSync();
  assert.ok(err.errors.netAmount && err.errors.worker && err.errors.createdBy);
});

test("Payment.payout defaults to null so legacy-compatible `{payout:null}` claims work", () => {
  const p = new Payment({ booking: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(), worker: new mongoose.Types.ObjectId(), amount: 1, paymentMethod: "online" });
  assert.equal(p.payout, null);
});

test("payout_completed is a registered notification type", () => {
  assert.ok(NOTIFICATION_TYPE_VALUES.includes("payout_completed"));
});

test("toCsv neutralises formula injection and quotes special characters", () => {
  const out = toCsv([{ label: "n", value: (r) => r.n }], [{ n: "=HYPERLINK(1)" }, { n: '@cmd' }, { n: 'a,"b"' }, { n: 12.5 }, { n: null }]);
  const lines = out.split("\r\n"); // trailing CRLF => last element is ""
  assert.equal(lines[1], "'=HYPERLINK(1)");
  assert.equal(lines[2], "'@cmd");
  assert.equal(lines[3], '"a,""b"""');
  assert.equal(lines[4], "12.5");
  assert.equal(lines[5], "");
});
