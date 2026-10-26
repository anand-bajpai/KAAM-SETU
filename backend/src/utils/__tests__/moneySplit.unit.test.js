import test from "node:test";
import assert from "node:assert/strict";
import { computeCommissionBreakdown, roundMoney } from "../money.js";

// Commission + worker amount must always equal the booking amount, to the paisa.
const cases = [
  [333.33, 10],
  [99.99, 15],
  [0.01, 10],
  [1000, 10],
  [12345.67, 12.5],
  [0.07, 50],
  [500, 33.3333],
];

for (const [amount, rate] of cases) {
  test(`split is exact for amount=${amount} rate=${rate}%`, () => {
    const { grossAmount, commissionAmount, workerAmount } = computeCommissionBreakdown(amount, rate);
    assert.equal(grossAmount, roundMoney(amount));
    assert.equal(roundMoney(commissionAmount + workerAmount), grossAmount);
    assert.ok(commissionAmount >= 0 && workerAmount >= 0);
  });
}

test("a zero rate leaves the whole amount with the worker", () => {
  const { commissionAmount, workerAmount } = computeCommissionBreakdown(250.5, 0);
  assert.equal(commissionAmount, 0);
  assert.equal(workerAmount, 250.5);
});

test("a 10% rate on 333.33 gives commission 33.33 and worker 300", () => {
  const { commissionAmount, workerAmount } = computeCommissionBreakdown(333.33, 10);
  assert.equal(commissionAmount, 33.33);
  assert.equal(workerAmount, 300);
});
