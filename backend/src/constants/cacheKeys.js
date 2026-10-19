/**
 * ============================================================
 * CACHE KEYS & TTLs — PHASE 13A
 * ============================================================
 * Centralized so every cached endpoint's key shape and TTL is
 * defined in exactly one place (same "one source of truth" convention
 * as constants/socketEvents.js, constants/auditActions.js). Never
 * build a "kaamsetu:..." string inline in a controller — import a
 * builder from here instead, so a future rename/restructure only
 * touches this file.
 *
 * TTL categories (spec section 10): short for anything that changes
 * via normal admin activity (services/categories), slightly shorter
 * still for worker availability (changes far more often — a worker
 * can toggle isAvailable any time), nothing long-lived — this project
 * has no "public configuration" endpoint yet to justify a longer tier.
 * ============================================================
 */

export const TTL = Object.freeze({
  SERVICE_LIST: 60, // seconds
  SERVICE_DETAIL: 120,
  CATEGORY_LIST: 120,
  CATEGORY_DETAIL: 180,
  WORKERS_PUBLIC: 30, // availability changes frequently — shortest TTL of the set
});

/**
 * Query-driven list keys need every filter folded into the key
 * itself — otherwise two different filtered views would collide on
 * one cache entry and serve each other's results. `undefined`/empty
 * filter values are normalized to a stable placeholder so
 * "?search=" and no ?search at all hash to the same key rather than
 * silently fragmenting the cache.
 */
function normalize(value) {
  return value === undefined || value === null || value === "" ? "_" : String(value);
}

export const CacheKeys = Object.freeze({
  serviceList: ({ search, category } = {}) => `services:list:${normalize(search)}:${normalize(category)}`,
  serviceListPattern: () => "services:list:*",
  serviceDetail: (id) => `service:${id}`,

  categoryList: ({ search } = {}) => `categories:list:${normalize(search)}`,
  categoryListPattern: () => "categories:list:*",
  categoryDetail: (id) => `category:${id}`,

  // Phase 18: namespace bumped from "workers:public:" to "workers:public-v2:"
  // because the cached shape changed (private fields removed). Entries under
  // the old namespace are never read again. The pattern deletes both namespaces.
  workersPublic: ({ category, city } = {}) => `workers:public-v2:${normalize(city)}:${normalize(category)}`,
  // Matches both "workers:public:…" (legacy) and "workers:public-v2:…".
  workersPublicPattern: () => "workers:public*:*",
});

export default { TTL, CacheKeys };
