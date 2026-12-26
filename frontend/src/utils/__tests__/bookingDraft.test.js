import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOKING_DRAFT_KEY,
  sanitizeBookingDraft,
  saveBookingDraft,
  loadBookingDraft,
  clearBookingDraft,
} from "../bookingDraft.js";

/** In-memory stand-in for sessionStorage. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

const FULL = {
  category: "electrician",
  description: "Fan not working",
  address: "Flat 4, Sector 12",
  city: "Ghaziabad",
  scheduledDate: "2026-10-20",
  scheduledTime: "10:30",
};

test("round trip: a saved draft loads back unchanged", () => {
  const s = memoryStorage();
  saveBookingDraft(s, FULL);
  assert.deepEqual(loadBookingDraft(s), FULL);
});

test("only known fields are persisted; identifiers and unknown keys are dropped", () => {
  const s = memoryStorage();
  saveBookingDraft(s, { ...FULL, workerId: "65f0c0ffee", role: "admin", token: "secret" });
  const stored = JSON.parse(s.getItem(BOOKING_DRAFT_KEY));
  assert.equal("workerId" in stored, false);
  assert.equal("role" in stored, false);
  assert.equal("token" in stored, false);
});

test("over-long fields are truncated to their limits", () => {
  const clean = sanitizeBookingDraft({ description: "x".repeat(5000), address: "y".repeat(999) });
  assert.equal(clean.description.length, 2000);
  assert.equal(clean.address.length, 300);
});

test("non-string values are ignored", () => {
  assert.equal(sanitizeBookingDraft({ description: 42, address: null, city: ["Ghaziabad"] }), null);
  assert.deepEqual(sanitizeBookingDraft({ description: "ok", address: 7 }), { description: "ok" });
});

test("an all-blank form removes the stored draft instead of keeping empty data", () => {
  const s = memoryStorage();
  saveBookingDraft(s, FULL);
  saveBookingDraft(s, { category: "electrician", description: "   ", address: "", city: "", scheduledDate: "", scheduledTime: "" });
  assert.equal(s.getItem(BOOKING_DRAFT_KEY), null);
});

test("corrupt stored JSON loads as no draft, without throwing", () => {
  const s = memoryStorage();
  s.setItem(BOOKING_DRAFT_KEY, "{not json");
  assert.equal(loadBookingDraft(s), null);
});

test("a stored value that is not an object loads as no draft", () => {
  const s = memoryStorage();
  s.setItem(BOOKING_DRAFT_KEY, JSON.stringify(["array", "not", "draft"]));
  assert.equal(loadBookingDraft(s), null);
});

test("storage that throws never breaks the form", () => {
  const broken = {
    getItem: () => { throw new Error("denied"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("denied"); },
  };
  assert.doesNotThrow(() => saveBookingDraft(broken, FULL));
  assert.equal(loadBookingDraft(broken), null);
  assert.doesNotThrow(() => clearBookingDraft(broken));
});

test("missing storage (no window) is a no-op", () => {
  assert.doesNotThrow(() => saveBookingDraft(null, FULL));
  assert.equal(loadBookingDraft(null), null);
  assert.doesNotThrow(() => clearBookingDraft(null));
});

test("clear removes the draft", () => {
  const s = memoryStorage();
  saveBookingDraft(s, FULL);
  clearBookingDraft(s);
  assert.equal(loadBookingDraft(s), null);
});

test("a booking draft belongs to one account in a shared tab", () => {
  const storage = memoryStorage();
  saveBookingDraft(storage, FULL, "first");
  assert.equal(loadBookingDraft(storage, "second"), null);
  saveBookingDraft(storage, { address: "Other home" }, "second");
  clearBookingDraft(storage, "second");
  assert.deepEqual(loadBookingDraft(storage, "first"), FULL);
  assert.equal(loadBookingDraft(storage, "second"), null);
});
