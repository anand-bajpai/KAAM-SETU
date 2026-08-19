import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * ============================================================
 * PAYMENT LOGGING SAFETY — PHASE 10D-2 (spec section "Tests" #12)
 * ============================================================
 *
 * payment.controller.js touches Razorpay order/signature secrets,
 * webhook secrets, and full request bodies — but never actually
 * imports/instantiates them into an object handed to Model.create()
 * from raw untyped input, which makes a clean "call the function and
 * assert on captured log output" test require standing up a mocked
 * Mongoose model, a mocked Razorpay client, and a mocked
 * request/response for every branch. Given every logger.error(...)
 * call site in this file is a small, easily-reviewed literal object
 * (see payment.controller.js itself), a static check that no logging
 * call site's SOURCE TEXT references a secret-bearing variable is a
 * fast, reliable complement to that manual review — if anyone adds a
 * new logger.error(...)/logger.warn(...) call in this file that
 * closes over `razorpay_signature`, `RAZORPAY_KEY_SECRET`,
 * `RAZORPAY_WEBHOOK_SECRET`, `req.body`, or similar, this test fails
 * immediately rather than relying on someone reading the diff.
 * ============================================================
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const source = readFileSync(path.join(__dirname, "../payment.controller.js"), "utf8");

function loggerCallBlocks(src) {
  const blocks = [];
  const callSites = [...src.matchAll(/logger\.(error|warn|info|debug)\(/g)];
  for (const match of callSites) {
    const start = match.index;
    const openParenIndex = start + match[0].length - 1;
    let depth = 1;
    let i = openParenIndex + 1;
    while (i < src.length && depth > 0) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") depth--;
      i++;
    }
    // Slice exactly the call expression itself — "logger.x(" through its
    // matching close paren — never anything after it (e.g. a trailing
    // comment on the next line), so scanning below can't produce false
    // positives from unrelated nearby text.
    blocks.push(src.slice(start, i));
  }
  return blocks;
}

test("payment.controller.js: every logger.* call site exists (sanity check the file was actually migrated)", () => {
  const blocks = loggerCallBlocks(source);
  assert.ok(blocks.length >= 5, "expected payment.controller.js to have multiple logger.* call sites");
});

test("payment.controller.js: no logger call site references the raw request body", () => {
  for (const block of loggerCallBlocks(source)) {
    assert.doesNotMatch(block, /req\.body/, `logger call references req.body:\n${block}`);
  }
});

test("payment.controller.js: no logger call site references Razorpay secrets or signatures", () => {
  const forbidden = [
    /razorpay_signature/i,
    /RAZORPAY_KEY_SECRET/,
    /RAZORPAY_WEBHOOK_SECRET/,
    /\bsecret\s*[:,]/i, // a `secret` VALUE being logged, not the word "secret" in a message string
    /\bsignature\s*[:,]/i, // a `signature` VALUE being logged, not the word in a message string
  ];
  for (const block of loggerCallBlocks(source)) {
    for (const pattern of forbidden) {
      assert.doesNotMatch(block, pattern, `logger call may reference a secret/signature:\n${block}`);
    }
  }
});

test("payment.controller.js: webhook signature verification never logs the computed/expected signature", () => {
  // The webhook handler verifies signatures via verifyWebhookSignature()
  // — confirm no call site anywhere in the file logs `signature` or
  // `req.headers["x-razorpay-signature"]` directly.
  assert.doesNotMatch(source, /logger\.[a-z]+\([^)]*x-razorpay-signature/i);
});
