import Category from "../models/Category.js";
import { slugify } from "./category.service.js";

/**
 * ============================================================
 * CATEGORY RESOLVER — one canonical value for "service category"
 * ============================================================
 *
 * Booking.category and workerProfile.categories are plain strings, and
 * worker matching compares them by exact equality. The canonical value
 * is the Category.slug (e.g. "ac-repair"). Before this module, a worker
 * typing "AC Repair" was stored as "ac repair" and could never match a
 * booking for "ac-repair".
 *
 * Resolution rules (pure — see resolveAgainst):
 *   - Each input is reduced with slugify() ("AC Repair", "ac repair",
 *     "ac-repair" all become "ac-repair").
 *   - If active Categories exist, the input must match an active
 *     category's slug OR the slugified form of its name; the canonical
 *     slug is returned. Unknown values are rejected.
 *   - If NO active categories exist (not yet seeded — legacy /
 *     fresh install) the slugified value is accepted as-is, so existing
 *     deployments keep working until `npm run seed:categories` is run.
 */

export const MAX_CATEGORIES_PER_WORKER = 10;
const MAX_CATEGORY_INPUT_LENGTH = 60;

/**
 * Pure core. `categories` is an array of { slug, name } (active only).
 * @returns {{ ok: true, categories: string[] } | { ok: false, message: string, invalid?: string[] }}
 */
export function resolveAgainst(inputs, categories, { max = MAX_CATEGORIES_PER_WORKER } = {}) {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { ok: false, message: "At least one service category is required" };
  }
  if (inputs.length > max * 3) {
    return { ok: false, message: `Too many categories (max ${max})` };
  }

  const lookup = new Map();
  for (const c of categories || []) {
    lookup.set(c.slug, c.slug);
    const fromName = slugify(c.name || "");
    if (fromName && !lookup.has(fromName)) lookup.set(fromName, c.slug);
  }
  const legacyMode = lookup.size === 0;

  const resolved = [];
  const invalid = [];

  for (const raw of inputs) {
    if (typeof raw !== "string" || raw.length > MAX_CATEGORY_INPUT_LENGTH) {
      invalid.push(typeof raw === "string" ? raw.slice(0, MAX_CATEGORY_INPUT_LENGTH) : String(typeof raw));
      continue;
    }
    const key = slugify(raw);
    if (!key) continue; // blank entries (e.g. trailing comma) are ignored

    const canonical = legacyMode ? key : lookup.get(key);
    if (!canonical) {
      invalid.push(raw.trim());
      continue;
    }
    if (!resolved.includes(canonical)) resolved.push(canonical);
  }

  if (invalid.length > 0) {
    return { ok: false, message: `Unknown service category: ${invalid.join(", ")}`, invalid };
  }
  if (resolved.length === 0) {
    return { ok: false, message: "At least one service category is required" };
  }
  if (resolved.length > max) {
    return { ok: false, message: `A worker can offer at most ${max} categories` };
  }
  return { ok: true, categories: resolved };
}

async function loadActiveCategories() {
  return Category.find({ isActive: true }).select("slug name").lean();
}

/** Resolve a list of categories (worker registration / profile edit). */
export async function resolveCategories(inputs, options) {
  return resolveAgainst(inputs, await loadActiveCategories(), options);
}

/** Resolve one category (booking creation). */
export async function resolveCategory(input) {
  if (typeof input !== "string") {
    return { ok: false, message: "category must be a string" };
  }
  const result = resolveAgainst([input], await loadActiveCategories(), { max: 1 });
  return result.ok ? { ok: true, category: result.categories[0] } : result;
}

export default { resolveAgainst, resolveCategories, resolveCategory, MAX_CATEGORIES_PER_WORKER };
