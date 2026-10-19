import test from "node:test";
import assert from "node:assert/strict";
import { isStrictEmailAddress, assertSingleRecipient } from "../emailAddress.js";
import { sendEmail } from "../../services/email.service.js";

/**
 * Phase 3 regression: a recipient must be exactly one ordinary address. Commas, separators,
 * quotes, angle brackets, and malformed domains are refused before any transport work.
 */

const VALID = [
  "user@example.com",
  "student.one+tag@example.co.in",
  "a_b-c%d@sub.domain-example.org",
  "x@ab.io",
];

const INVALID = [
  ["comma-separated second recipient", "victim@example.com,attacker@example.org"],
  ["semicolon separator", "a@example.com;b@example.org"],
  ["space inside", "a b@example.com"],
  ["angle brackets", "<a@example.com>"],
  ["display name", "Name <a@example.com>"],
  ["quoted local part", "\"a\"@example.com"],
  ["two at-signs", "a@@example.com"],
  ["no domain dot", "a@localhost"],
  ["leading dot in local part", ".a@example.com"],
  ["trailing dot in local part", "a.@example.com"],
  ["double dot in local part", "a..b@example.com"],
  ["domain label starts with hyphen", "a@-example.com"],
  ["domain label ends with dot", "a@example..com"],
  ["numeric top-level domain", "a@example.123"],
  ["empty local part", "@example.com"],
  ["empty domain", "a@"],
  ["empty string", ""],
  ["null", null],
  ["array", ["a@example.com"]],
  ["object", { address: "a@example.com" }],
  ["too long", `${"a".repeat(65)}@example.com`],
];

test("strict address check accepts ordinary single addresses", () => {
  for (const address of VALID) {
    assert.equal(isStrictEmailAddress(address), true, `should accept ${address}`);
  }
});

for (const [label, value] of INVALID) {
  test(`strict address check refuses: ${label}`, () => {
    assert.equal(isStrictEmailAddress(value), false, `should refuse ${JSON.stringify(value)}`);
  });
}

test("assertSingleRecipient throws for a multi-recipient value", () => {
  assert.throws(() => assertSingleRecipient("victim@example.com,attacker@example.org"), /not a single valid email/);
});

test("sendEmail refuses a multi-recipient value before any configuration check", async () => {
  // The address is refused before the 'not configured' branch, so this holds even when SMTP is unset.
  await assert.rejects(
    () => sendEmail({ to: "victim@example.com,attacker@example.org", subject: "s", html: "h", text: "t", type: "test" }),
    /not a single valid email/
  );
});

test("sendEmail still accepts a valid single recipient (simulated when SMTP is unset)", async () => {
  const saved = { host: process.env.EMAIL_HOST, user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD };
  delete process.env.EMAIL_HOST;
  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_PASSWORD;
  try {
    const result = await sendEmail({ to: "user@example.com", subject: "s", html: "h", text: "t", type: "test" });
    assert.deepEqual(result, { simulated: true });
  } finally {
    if (saved.host !== undefined) process.env.EMAIL_HOST = saved.host;
    if (saved.user !== undefined) process.env.EMAIL_USER = saved.user;
    if (saved.pass !== undefined) process.env.EMAIL_PASSWORD = saved.pass;
  }
});
