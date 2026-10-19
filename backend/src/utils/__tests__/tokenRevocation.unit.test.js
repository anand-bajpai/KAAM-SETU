import test from "node:test";
import assert from "node:assert/strict";
import { isAccessTokenRevoked } from "../tokens.js";

/**
 * Phase 3 regression: the access-token revocation rule. A token is revoked when it was issued
 * before the account's tokensValidAfter cutoff. The cases below pin the boundaries that
 * matter in practice (same millisecond, a token minted just after the cutoff, legacy tokens).
 */

const CUTOFF = new Date("2026-10-15T10:00:00.500Z");

test("no cutoff set: nothing is revoked", () => {
  assert.equal(isAccessTokenRevoked({ iatMs: 1 }, { tokensValidAfter: null }), false);
  assert.equal(isAccessTokenRevoked({ iatMs: 1 }, {}), false);
  assert.equal(isAccessTokenRevoked({ iatMs: 1 }, null), false);
});

test("token issued before the cutoff is revoked", () => {
  assert.equal(isAccessTokenRevoked({ iatMs: CUTOFF.getTime() - 1 }, { tokensValidAfter: CUTOFF }), true);
});

test("token issued exactly at the cutoff is NOT revoked (same-millisecond re-login)", () => {
  assert.equal(isAccessTokenRevoked({ iatMs: CUTOFF.getTime() }, { tokensValidAfter: CUTOFF }), false);
});

test("token issued after the cutoff is NOT revoked, even in the same second", () => {
  // Same whole second (10:00:00), but issued after the cutoff at .500.
  assert.equal(isAccessTokenRevoked({ iatMs: CUTOFF.getTime() + 200 }, { tokensValidAfter: CUTOFF }), false);
});

test("legacy token without iatMs falls back to whole-second iat", () => {
  const iatSecondsBeforeCutoff = Math.floor(CUTOFF.getTime() / 1000) - 60;
  assert.equal(isAccessTokenRevoked({ iat: iatSecondsBeforeCutoff }, { tokensValidAfter: CUTOFF }), true);
  const iatSecondsAfterCutoff = Math.floor(CUTOFF.getTime() / 1000) + 60;
  assert.equal(isAccessTokenRevoked({ iat: iatSecondsAfterCutoff }, { tokensValidAfter: CUTOFF }), false);
});

test("a token with no issue-time claim is revoked once a cutoff exists (fail closed)", () => {
  assert.equal(isAccessTokenRevoked({}, { tokensValidAfter: CUTOFF }), true);
});

test("cutoff read back from storage as an ISO string is compared correctly", () => {
  assert.equal(
    isAccessTokenRevoked({ iatMs: CUTOFF.getTime() - 1 }, { tokensValidAfter: CUTOFF.toISOString() }),
    true
  );
});
