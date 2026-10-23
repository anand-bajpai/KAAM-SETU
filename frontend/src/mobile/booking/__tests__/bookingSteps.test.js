import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOKING_STEPS,
  todayISO,
  businessNow,
  validateStep,
  firstInvalidStep,
  buildBookingPayload,
  presetServiceFor,
  selectionPrice,
} from "../bookingSteps.js";

const TODAY = "2026-10-21";

const VALID = {
  category: "electrician",
  description: "  Ceiling fan not working ",
  name: "Ravi Kumar",
  email: "ravi@example.com",
  address: "B-12, Sector 62",
  city: "Noida",
  scheduledDate: "2026-10-22",
  scheduledTime: "",
};

test("the flow has four steps and ends with review", () => {
  assert.deepEqual(BOOKING_STEPS.map((s) => s.key), ["service", "address", "schedule", "review"]);
});

test("todayISO formats the local calendar date with zero padding", () => {
  assert.equal(todayISO(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(todayISO(new Date(2026, 10, 21, 0, 1)), "2026-11-21");
});

test("a fully valid form passes every step", () => {
  assert.equal(firstInvalidStep(VALID, TODAY), null);
});

test("service step needs a category and a description", () => {
  const errs = validateStep("service", { ...VALID, category: "", description: "   " }, TODAY);
  assert.ok(errs.category);
  assert.ok(errs.description);
});

test("descriptions over the limit are rejected", () => {
  const errs = validateStep("service", { ...VALID, description: "x".repeat(2001) }, TODAY);
  assert.match(errs.description, /2000/);
});

test("address step needs an address and a city", () => {
  const errs = validateStep("address", { ...VALID, address: "", city: "  " }, TODAY);
  assert.ok(errs.address);
  assert.ok(errs.city);
});

test("schedule step rejects a missing date and a past date, but accepts today", () => {
  assert.ok(validateStep("schedule", { ...VALID, scheduledDate: "" }, TODAY).scheduledDate);
  assert.ok(validateStep("schedule", { ...VALID, scheduledDate: "2026-10-20" }, TODAY).scheduledDate);
  assert.deepEqual(validateStep("schedule", { ...VALID, scheduledDate: TODAY }, TODAY), {});
});

test("schedule step rejects a malformed date string", () => {
  assert.ok(validateStep("schedule", { ...VALID, scheduledDate: "22/10/2026" }, TODAY).scheduledDate);
});

test("firstInvalidStep points at the earliest broken step", () => {
  const bad = firstInvalidStep({ ...VALID, city: "", scheduledDate: "" }, TODAY);
  assert.equal(bad.index, 1, "address comes before schedule");
  assert.ok(bad.errors.city);
});

test("buildBookingPayload trims text, drops an empty time and includes a chosen pro only", () => {
  const payload = buildBookingPayload(VALID, "");
  assert.equal(payload.description, "Ceiling fan not working");
  assert.equal(payload.address, "B-12, Sector 62");
  assert.equal("scheduledTime" in payload, true);
  assert.equal(payload.scheduledTime, undefined);
  assert.equal("workerId" in payload, false);

  const withPro = buildBookingPayload({ ...VALID, scheduledTime: "10:30" }, "w123");
  assert.equal(withPro.scheduledTime, "10:30");
  assert.equal(withPro.workerId, "w123");
});

test("business date and time are read in India Standard Time, not UTC or the device zone", () => {
  // 19:00 UTC on 21 Oct is 00:30 on 22 Oct in India.
  assert.deepEqual(businessNow(new Date("2026-10-21T19:00:00Z")), { date: "2026-10-22", time: "00:30" });
  // 04:30 UTC is 10:00 in India, same calendar day.
  assert.deepEqual(businessNow(new Date("2026-10-21T04:30:00Z")), { date: "2026-10-21", time: "10:00" });
});

test("a time earlier than now is rejected for today, a later time or another day is accepted", () => {
  const today = { ...VALID, scheduledDate: TODAY, scheduledTime: "09:00" };
  assert.ok(validateStep("schedule", today, TODAY, "10:00").scheduledTime);
  assert.deepEqual(validateStep("schedule", { ...today, scheduledTime: "11:00" }, TODAY, "10:00"), {});
  assert.deepEqual(validateStep("schedule", { ...today, scheduledDate: "2026-10-22" }, TODAY, "10:00"), {});
});

test("a time is never rejected on a future date, and a blank time is always allowed", () => {
  assert.deepEqual(validateStep("schedule", { ...VALID, scheduledDate: "2026-10-22", scheduledTime: "06:00" }, TODAY, "10:00"), {});
  assert.deepEqual(validateStep("schedule", { ...VALID, scheduledDate: TODAY, scheduledTime: "" }, TODAY, "10:00"), {});
});

test("firstInvalidStep also catches a time that has already passed today", () => {
  const bad = firstInvalidStep({ ...VALID, scheduledDate: TODAY, scheduledTime: "08:00" }, TODAY, "10:00");
  assert.equal(bad.index, 2);
  assert.ok(bad.errors.scheduledTime);
});

test("the review step names a service only while its category is still selected", () => {
  const preset = { presetCategory: "ac-repair", presetServiceName: "Gas refill", category: "ac-repair" };
  assert.equal(presetServiceFor(preset), "Gas refill");
  assert.equal(presetServiceFor({ ...preset, category: "plumber" }), "");
  assert.equal(presetServiceFor({ presetCategory: "", presetServiceName: "Gas refill", category: "" }), "");
});

test("the review price is the chosen service's price when known, otherwise the category minimum", () => {
  const services = [
    { name: "Gas refill", categorySlug: "ac-repair", basePrice: 1500 },
    { name: "Service", categorySlug: "ac-repair", basePrice: null },
  ];
  assert.equal(selectionPrice({ services, categorySlug: "ac-repair", serviceName: "gas REFILL", categoryStartingPrice: 500 }), 1500);
  assert.equal(selectionPrice({ services, categorySlug: "ac-repair", serviceName: "Service", categoryStartingPrice: 500 }), 500);
  assert.equal(selectionPrice({ services, categorySlug: "plumber", serviceName: "Gas refill", categoryStartingPrice: 300 }), 300);
  assert.equal(selectionPrice({ services, categorySlug: "ac-repair", serviceName: "", categoryStartingPrice: null }), null);
});

test("address step needs the customer's name and a valid email before booking", () => {
  const noName = validateStep("address", { ...VALID, name: " " }, TODAY);
  assert.ok(noName.name, "blank name is rejected");
  const shortName = validateStep("address", { ...VALID, name: "R" }, TODAY);
  assert.ok(shortName.name, "one-letter name is rejected");
  const badEmail = validateStep("address", { ...VALID, email: "ravi@" }, TODAY);
  assert.ok(badEmail.email, "incomplete email is rejected");
  const missingEmail = validateStep("address", { ...VALID, email: "" }, TODAY);
  assert.ok(missingEmail.email, "empty email is rejected");
  assert.deepEqual(validateStep("address", VALID, TODAY), {}, "a complete address step is valid");
});

test("an instant-service request is marked as a quick job; an ordinary booking is not", async () => {
  const { buildBookingPayload } = await import("../bookingSteps.js");
  const form = { category: "ac-repair", description: " AC not cooling ", address: "B-12", city: "Noida", scheduledDate: "2026-10-23", scheduledTime: "" };
  const quick = buildBookingPayload(form, "", { quickJob: true });
  assert.equal(quick.quickJob, true);
  assert.equal(quick.description, "AC not cooling");
  const ordinary = buildBookingPayload(form, "");
  assert.equal("quickJob" in ordinary, false);
});
