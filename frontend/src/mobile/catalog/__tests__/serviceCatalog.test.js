import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeServices,
  startingPrice,
  buildCategoryItems,
  buildSections,
  searchCatalog,
  priceLabel,
  serviceCountLabel,
  bookingRouteState,
  formatRupees,
  OTHER_SECTION_ID,
} from "../serviceCatalog.js";

const CATS = [
  { id: "electrician", name: "Electrician" },
  { id: "plumber", name: "Plumber" },
  { id: "painter", name: "Painter" },
  { id: "cleaning", name: "Cleaning" },
  { id: "pest-control", name: "Pest Control" },
];

const RAW = [
  { _id: "s1", name: "Fan installation", description: "Ceiling fan fit", basePrice: 350, category: { name: "Electrician", slug: "electrician", isActive: true } },
  { _id: "s2", name: "Switch repair", description: "", basePrice: 199, category: { name: "Electrician", slug: "electrician", isActive: true } },
  { _id: "s3", name: "Tap leak", description: "", basePrice: "250", category: { name: "Plumber", slug: "plumber", isActive: true } },
  { _id: "s4", name: "Retired service", description: "", basePrice: 10, category: { name: "Painter", slug: "painter", isActive: false } },
  { _id: "s5", name: "No category", description: "", basePrice: 10, category: null },
  { _id: "s6", name: "", description: "", basePrice: 10, category: { name: "Cleaning", slug: "cleaning", isActive: true } },
  { _id: "s7", name: "Bad price", description: "", basePrice: "abc", category: { name: "Cleaning", slug: "cleaning", isActive: true } },
];

test("normalizeServices keeps only named services in active, populated categories", () => {
  const out = normalizeServices(RAW);
  assert.deepEqual(out.map((s) => s.id), ["s1", "s2", "s3", "s7"]);
  assert.equal(out[2].basePrice, 250, "numeric strings are accepted as prices");
  assert.equal(out[3].basePrice, null, "unparseable prices become null, not NaN");
});

test("normalizeServices tolerates non-array input", () => {
  assert.deepEqual(normalizeServices(undefined), []);
  assert.deepEqual(normalizeServices(null), []);
});

test("startingPrice is the lowest real price, or null when no service has one", () => {
  const services = normalizeServices(RAW);
  assert.equal(startingPrice(services.filter((s) => s.categorySlug === "electrician")), 199);
  assert.equal(startingPrice([]), null);
  assert.equal(startingPrice(services.filter((s) => s.categorySlug === "cleaning")), null);
});

test("buildCategoryItems attaches services and counts without inventing any", () => {
  const items = buildCategoryItems(CATS, normalizeServices(RAW));
  const electrician = items.find((i) => i.slug === "electrician");
  assert.equal(electrician.serviceCount, 2);
  assert.equal(electrician.startingPrice, 199);
  const pest = items.find((i) => i.slug === "pest-control");
  assert.equal(pest.serviceCount, 0);
  assert.equal(pest.startingPrice, null);
});

test("buildSections places real categories into their sections", () => {
  const items = buildCategoryItems(CATS, normalizeServices(RAW));
  const sections = buildSections(items);
  assert.deepEqual(sections.map((s) => s.id), ["repair", "improve", "clean", OTHER_SECTION_ID]);
  const bySection = Object.fromEntries(sections.map((s) => [s.id, s.items.map((i) => i.slug)]));
  assert.deepEqual(bySection.repair, ["electrician", "plumber"]);
  assert.deepEqual(bySection.improve, ["painter"]);
  assert.deepEqual(bySection.clean, ["cleaning"]);
  assert.deepEqual(bySection[OTHER_SECTION_ID], ["pest-control"]);
});

test("unlisted categories fall into 'More services' so new trades appear automatically", () => {
  const items = buildCategoryItems(CATS, []);
  const sections = buildSections(items);
  const more = sections.find((s) => s.id === OTHER_SECTION_ID);
  assert.ok(more, "a 'More services' section exists");
  assert.deepEqual(more.items.map((i) => i.slug), ["pest-control"]);
});

test("buildSections never returns a section without items", () => {
  const sections = buildSections(buildCategoryItems([], []));
  assert.deepEqual(sections, []);
});

test("searchCatalog returns null for blank queries and matches names case-insensitively", () => {
  const services = normalizeServices(RAW);
  const items = buildCategoryItems(CATS, services);
  assert.equal(searchCatalog("   ", items, services), null);
  const res = searchCatalog("ELECTRIC", items, services);
  assert.deepEqual(res.items.map((i) => i.slug), ["electrician"]);
  const svc = searchCatalog("fan", items, services);
  assert.deepEqual(svc.services.map((s) => s.id), ["s1"]);
});

test("searchCatalog matches a service through its category name", () => {
  const services = normalizeServices(RAW);
  const items = buildCategoryItems(CATS, services);
  const res = searchCatalog("plumber", items, services);
  assert.ok(res.services.some((s) => s.id === "s3"));
});

test("priceLabel and serviceCountLabel never show a number that is not in the data", () => {
  assert.equal(priceLabel({ startingPrice: 199 }), `Starting at ${formatRupees(199)}`);
  assert.equal(priceLabel({ startingPrice: null }), "Rates on profile");
  assert.equal(serviceCountLabel({ serviceCount: 1 }), "1 service");
  assert.equal(serviceCountLabel({ serviceCount: 3 }), "3 services");
  assert.equal(serviceCountLabel({ serviceCount: 0 }), "Book to see available pros");
});

test("formatRupees uses Indian digit grouping with the rupee sign", () => {
  assert.equal(formatRupees(1200), "₹1,200");
});

test("bookingRouteState maps a service to the booking screen's preset keys", () => {
  assert.deepEqual(bookingRouteState({ categorySlug: "plumber", serviceName: "Tap leak", city: "Noida" }), {
    presetCategory: "plumber",
    presetServiceName: "Tap leak",
    presetCity: "Noida",
  });
});
