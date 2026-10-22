/**
 * Pure helpers for the mobile service catalog. No React, no network and no
 * icons, so they can be unit tested with `node --test`.
 *
 * Everything shown on the mobile home and services screens is derived from
 * real data: category slugs/names from GET /categories and active services
 * (with `basePrice`) from GET /services. Nothing here invents prices,
 * ratings, availability or promotions.
 */

import { defaultT, plural } from "../i18n/i18n.js";

/**
 * Discovery sections, built only from real category slugs (see the backend
 * seed in utils/seedCategories.js). Categories that are not listed here still
 * appear, under "More services", so new categories show up without a code change.
 */
export const SECTION_DEFS = [
  {
    id: "repair",
    title: "Repair & installation",
    subtitle: "Electrical, plumbing, AC and CCTV work",
    slugs: ["electrician", "plumber", "ac-repair", "cctv"],
  },
  {
    id: "improve",
    title: "Home improvement",
    subtitle: "Painting, carpentry, masonry and interiors",
    slugs: ["painter", "carpenter", "mason", "interior"],
  },
  {
    id: "clean",
    title: "Cleaning essentials",
    subtitle: "Keep your home spotless",
    slugs: ["cleaning"],
  },
];

export const OTHER_SECTION_ID = "more";

function toPrice(value) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Maps raw GET /services rows to the shape the mobile screens use.
 * Rows without a name or a populated, active category are dropped.
 */
export function normalizeServices(rawServices) {
  if (!Array.isArray(rawServices)) return [];
  const out = [];
  for (const s of rawServices) {
    const slug = s?.category?.slug;
    if (!s?.name || !slug || s.category?.isActive === false) continue;
    out.push({
      id: String(s._id ?? s.id ?? `${slug}:${s.name}`),
      name: String(s.name),
      description: typeof s.description === "string" ? s.description : "",
      basePrice: toPrice(s.basePrice),
      categorySlug: slug,
      categoryName: s.category.name || slug,
    });
  }
  return out;
}

/** Lowest catalog reference price among services, or null when none has a price. */
export function startingPrice(services) {
  let min = null;
  for (const s of services) {
    if (s.basePrice == null) continue;
    if (min === null || s.basePrice < min) min = s.basePrice;
  }
  return min;
}

/** One entry per category, with its active services and lowest price. */
export function buildCategoryItems(categories, services) {
  const bySlug = new Map();
  for (const s of services) {
    if (!bySlug.has(s.categorySlug)) bySlug.set(s.categorySlug, []);
    bySlug.get(s.categorySlug).push(s);
  }
  return categories.map((c) => {
    const list = bySlug.get(c.id) || [];
    return {
      slug: c.id,
      name: c.name,
      services: list,
      serviceCount: list.length,
      startingPrice: startingPrice(list),
    };
  });
}

/** Discovery sections. Sections with no categories are omitted, never shown empty. */
export function buildSections(items, t = defaultT) {
  const used = new Set();
  const sections = SECTION_DEFS.map((def) => {
    const picked = def.slugs.map((slug) => items.find((i) => i.slug === slug)).filter(Boolean);
    picked.forEach((i) => used.add(i.slug));
    return { id: def.id, title: t(`section.${def.id}.title`), subtitle: t(`section.${def.id}.subtitle`), items: picked };
  });
  const rest = items.filter((i) => !used.has(i.slug));
  if (rest.length > 0) {
    sections.push({
      id: OTHER_SECTION_ID,
      title: t("section.more.title"),
      subtitle: t("section.more.subtitle"),
      items: rest,
    });
  }
  return sections.filter((s) => s.items.length > 0);
}

export function findSection(sections, id) {
  return sections.find((s) => s.id === id) || null;
}

/**
 * Search across categories (by name) and services (by name or description).
 * Returns null for an empty query so callers can show the normal page.
 */
export function searchCatalog(query, items, services, serviceLimit = 8) {
  const q = (query || "").trim().toLowerCase();
  if (!q) return null;
  const matchedItems = items.filter((i) => i.name.toLowerCase().includes(q));
  const matchedServices = services
    .filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.categoryName.toLowerCase().includes(q)
    )
    .slice(0, serviceLimit);
  return { items: matchedItems, services: matchedServices };
}

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatRupees(amount) {
  return INR.format(amount);
}

/** Price line for a category or service. Never invents a number. */
export function priceLabel(item, t = defaultT) {
  if (item.startingPrice != null) return t("price.startingAt", { amount: formatRupees(item.startingPrice) });
  return t("card.ratesOnProfile");
}

/** Price line for a single service (its catalog reference price). */
export function servicePriceLabel(service, t = defaultT) {
  return priceLabel({ startingPrice: service.basePrice }, t);
}

/** Subtitle for a category: how many services it lists, or the trust line when none are listed. */
export function serviceCountLabel(item, t = defaultT) {
  if (item.serviceCount > 0) return plural(t, "count.service", item.serviceCount);
  return t("count.noServices");
}

/** Route state understood by the booking screen (see MobileBook). */
export function bookingRouteState({ categorySlug, serviceName = "", city = "" }) {
  return {
    presetCategory: categorySlug,
    presetServiceName: serviceName,
    presetCity: city,
  };
}
