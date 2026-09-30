import test from "node:test";
import assert from "node:assert/strict";
import { resolveAgainst } from "../categoryResolver.service.js";
import { DEFAULT_CATEGORIES } from "../../utils/seedCategories.js";

const SEEDED = DEFAULT_CATEGORIES;

test("resolveAgainst: free-text variants all map to the canonical slug", () => {
  for (const input of ["AC Repair", "ac repair", "ac-repair", "  AC   REPAIR "]) {
    assert.deepEqual(resolveAgainst([input], SEEDED), { ok: true, categories: ["ac-repair"] }, input);
  }
});

test("resolveAgainst: matches by category NAME when the slug differs (Interior Design -> interior)", () => {
  assert.deepEqual(resolveAgainst(["Interior Design"], SEEDED).categories, ["interior"]);
  assert.deepEqual(resolveAgainst(["CCTV Install"], SEEDED).categories, ["cctv"]);
  assert.deepEqual(resolveAgainst(["interior"], SEEDED).categories, ["interior"]);
});

test("resolveAgainst: de-duplicates and ignores blank entries", () => {
  const r = resolveAgainst(["Plumber", "plumber", "", "  ", "Electrician"], SEEDED);
  assert.deepEqual(r, { ok: true, categories: ["plumber", "electrician"] });
});

test("resolveAgainst: unknown categories are rejected once categories are seeded", () => {
  const r = resolveAgainst(["plumber", "astrologer"], SEEDED);
  assert.equal(r.ok, false);
  assert.deepEqual(r.invalid, ["astrologer"]);
  assert.match(r.message, /astrologer/);
});

test("resolveAgainst: non-string and over-long inputs are rejected (no NoSQL-style objects)", () => {
  assert.equal(resolveAgainst([{ $ne: null }], SEEDED).ok, false);
  assert.equal(resolveAgainst([123], SEEDED).ok, false);
  assert.equal(resolveAgainst(["x".repeat(200)], SEEDED).ok, false);
});

test("resolveAgainst: empty / non-array input is rejected", () => {
  assert.equal(resolveAgainst([], SEEDED).ok, false);
  assert.equal(resolveAgainst("plumber", SEEDED).ok, false);
  assert.equal(resolveAgainst(["", " "], SEEDED).ok, false);
});

test("resolveAgainst: enforces the per-worker category cap", () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ slug: `c${i}`, name: `C${i}` }));
  const r = resolveAgainst(many.map((c) => c.slug), many);
  assert.equal(r.ok, false);
  assert.match(r.message, /at most 10/);
});

test("resolveAgainst: legacy mode (no active categories seeded) accepts and slugifies", () => {
  assert.deepEqual(resolveAgainst(["AC Repair", "Plumber"], []), { ok: true, categories: ["ac-repair", "plumber"] });
});
