import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * ============================================================
 * PAYMENT AUDIT LOGGING — PHASE 10E-2
 * ============================================================
 *
 * PHASE 10E-2 audit found that payment.controller.js created no
 * AuditLog entries at all for any payment event, despite
 * constants/auditActions.js already defining PAYMENT_VERIFIED/
 * PAYMENT_FAILED for exactly this purpose. This test file is the
 * regression guard for that fix: it statically confirms every
 * payment-state-changing branch calls logAuditAction(...) with the
 * right action, and — mirroring paymentLogging.unit.test.js's
 * approach for logger.* calls — that no logAuditAction(...) call
 * site's metadata ever closes over a secret/signature/raw request
 * body. logAuditAction/createAuditLog already sanitize metadata
 * recursively (see auditLog.service.js), so this is defense-in-depth,
 * not a replacement for that sanitization.
 * ============================================================
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const source = readFileSync(path.join(__dirname, "../payment.controller.js"), "utf8");

function auditLogCallBlocks(src) {
  const blocks = [];
  const callSites = [...src.matchAll(/logAuditAction\(/g)];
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
    blocks.push(src.slice(start, i));
  }
  return blocks;
}

test("payment.controller.js: imports logAuditAction and the audit action/resource constants", () => {
  assert.match(source, /import\s*\{\s*logAuditAction\s*\}\s*from\s*"\.\.\/utils\/auditLogger\.js"/);
  assert.match(source, /AUDIT_ACTIONS/);
  assert.match(source, /AUDIT_RESOURCE_TYPES/);
});

test("payment.controller.js: creating a payment (cash or online) logs PAYMENT_CREATED", () => {
  const blocks = auditLogCallBlocks(source);
  const created = blocks.filter((b) => /AUDIT_ACTIONS\.PAYMENT_CREATED/.test(b));
  // One call site in the cash branch, one in the online branch of createPayment.
  assert.equal(created.length, 2, "expected two PAYMENT_CREATED audit call sites (cash + online)");
});

test("payment.controller.js: successful online verification (checkout + webhook) logs PAYMENT_VERIFIED", () => {
  const blocks = auditLogCallBlocks(source);
  const verified = blocks.filter((b) => /AUDIT_ACTIONS\.PAYMENT_VERIFIED/.test(b));
  assert.equal(verified.length, 2, "expected two PAYMENT_VERIFIED audit call sites (verifyPayment + webhook)");
});

test("payment.controller.js: failed verification (checkout + webhook) logs PAYMENT_FAILED", () => {
  const blocks = auditLogCallBlocks(source);
  const failed = blocks.filter((b) => /AUDIT_ACTIONS\.PAYMENT_FAILED/.test(b));
  // verifyPayment, the webhook payment.failed branch, and the webhook amount/currency mismatch branch (Phase 3).
  assert.equal(failed.length, 3, "expected three PAYMENT_FAILED audit call sites (verifyPayment + webhook payment.failed + webhook amount mismatch)");
});

test("payment.controller.js: markCashCollected logs CASH_PAYMENT_CONFIRMED", () => {
  const blocks = auditLogCallBlocks(source);
  const cashConfirmed = blocks.filter((b) => /AUDIT_ACTIONS\.CASH_PAYMENT_CONFIRMED/.test(b));
  assert.equal(cashConfirmed.length, 1, "expected one CASH_PAYMENT_CONFIRMED audit call site");
});

test("payment.controller.js: no logAuditAction call site references the raw request body, a Razorpay secret, or a signature", () => {
  const forbidden = [
    /req\.body/,
    /razorpay_signature/i,
    /RAZORPAY_KEY_SECRET/,
    /RAZORPAY_WEBHOOK_SECRET/,
    /\bsecret\s*[:,]/i,
    /\bsignature\s*[:,]/i,
  ];
  for (const block of auditLogCallBlocks(source)) {
    for (const pattern of forbidden) {
      assert.doesNotMatch(block, pattern, `logAuditAction call may leak a secret/signature/body:\n${block}`);
    }
  }
});
