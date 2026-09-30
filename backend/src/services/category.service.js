import mongoose from "mongoose";
import Category from "../models/Category.js";

/**
 * ============================================================
 * CATEGORY SERVICE — PHASE 9A
 * ============================================================
 *
 * All category business logic lives here — controllers/category.controller.js
 * stays a thin HTTP-shaped wrapper around these functions, same split as
 * services/review.service.js / services/settlement.service.js.
 *
 * A small, typed error (`ServiceError`) is thrown for anything that
 * should map to a specific HTTP status other than 500 — the controller
 * reads `error.status` and responds accordingly, so this file never
 * touches `res` directly.
 * ============================================================
 */

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 1000;

/**
 * Derives a URL-safe slug from a category name. Not client-supplied —
 * always generated server-side so slugs stay consistent with `name`.
 */
export function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function validateName(name) {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new ServiceError(400, "name is required");
  }
  if (name.trim().length > MAX_NAME_LENGTH) {
    throw new ServiceError(400, `name cannot exceed ${MAX_NAME_LENGTH} characters`);
  }
}

function validateDescription(description) {
  if (description !== undefined && description !== null && description.length > MAX_DESCRIPTION_LENGTH) {
    throw new ServiceError(400, `description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters`);
  }
}

/**
 * GET /categories (public) and GET /admin/categories (admin).
 * `includeInactive` is only ever passed as true from the admin route —
 * the public route always omits it, so normal users/workers only ever
 * see active categories (spec section 4/12). `isActive`, when given by
 * the admin route as an explicit filter, narrows further; otherwise
 * (undefined) admins see both active and inactive categories.
 */
export async function listCategories({ includeInactive = false, search, isActive } = {}) {
  const filter = includeInactive ? {} : { isActive: true };

  if (includeInactive && typeof isActive === "boolean") {
    filter.isActive = isActive;
  }

  if (search && search.trim()) {
    filter.name = { $regex: search.trim(), $options: "i" };
  }

  const categories = await Category.find(filter).sort({ name: 1 }).lean();
  return categories;
}

/**
 * GET /categories/:id (public) and GET /admin/categories/:id (admin).
 * Public callers never see an inactive category — it 404s exactly like
 * a nonexistent one, so category existence isn't leaked either way.
 */
export async function getCategoryById(categoryId, { includeInactive = false } = {}) {
  if (!mongoose.isValidObjectId(categoryId)) {
    throw new ServiceError(404, "Category not found");
  }

  const category = await Category.findById(categoryId).lean();
  if (!category || (!includeInactive && !category.isActive)) {
    throw new ServiceError(404, "Category not found");
  }

  return category;
}

/**
 * POST /admin/categories — admin/super_admin only (route-level
 * authorize + requirePermission("manage_categories")). `createdBy` is
 * always `actingUser._id` — never trusted from the request body.
 */
export async function createCategory({ actingUser, name, description, icon }) {
  validateName(name);
  validateDescription(description);

  const slug = slugify(name);
  if (!slug) {
    throw new ServiceError(400, "name must contain at least one letter or number");
  }

  const existing = await Category.findOne({ $or: [{ slug }, { name: name.trim() }] });
  if (existing) {
    throw new ServiceError(409, "A category with this name already exists");
  }

  const category = await Category.create({
    name: name.trim(),
    slug,
    description: description ? description.trim() : "",
    icon: icon ? String(icon).trim() : "",
    createdBy: actingUser._id,
  });

  return category;
}

/**
 * PATCH /admin/categories/:id — name/description/icon only. Renaming
 * regenerates the slug (with the same duplicate check as create) so
 * slug and name never drift apart; `isActive` is intentionally NOT
 * editable here — use setCategoryStatus below (spec section 4 keeps
 * activate/deactivate as its own explicit action).
 */
export async function updateCategory({ actingUser, categoryId, name, description, icon }) {
  if (!mongoose.isValidObjectId(categoryId)) {
    throw new ServiceError(404, "Category not found");
  }

  const category = await Category.findById(categoryId);
  if (!category) {
    throw new ServiceError(404, "Category not found");
  }

  if (name !== undefined) {
    validateName(name);
    const slug = slugify(name);
    if (!slug) {
      throw new ServiceError(400, "name must contain at least one letter or number");
    }

    const existing = await Category.findOne({
      _id: { $ne: category._id },
      $or: [{ slug }, { name: name.trim() }],
    });
    if (existing) {
      throw new ServiceError(409, "A category with this name already exists");
    }

    // The slug is the canonical identifier stored on workers' categories
    // and bookings (see categoryResolver.service.js) — renaming a
    // category must NOT change it, or every existing worker/booking
    // reference would silently stop matching. Only the display name changes.
    category.name = name.trim();
  }

  if (description !== undefined) {
    validateDescription(description);
    category.description = description ? description.trim() : "";
  }

  if (icon !== undefined) {
    category.icon = icon ? String(icon).trim() : "";
  }

  category.updatedBy = actingUser._id;
  await category.save();

  return category;
}

/**
 * PATCH /admin/categories/:id/status — soft activate/deactivate only.
 * Never a hard delete (spec section 9) — historical Services/Bookings
 * referencing this category remain valid either way.
 */
export async function setCategoryStatus({ actingUser, categoryId, isActive }) {
  if (typeof isActive !== "boolean") {
    throw new ServiceError(400, "isActive must be true or false");
  }
  if (!mongoose.isValidObjectId(categoryId)) {
    throw new ServiceError(404, "Category not found");
  }

  const category = await Category.findById(categoryId);
  if (!category) {
    throw new ServiceError(404, "Category not found");
  }

  category.isActive = isActive;
  category.updatedBy = actingUser._id;
  await category.save();

  return category;
}

export default {
  slugify,
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  setCategoryStatus,
};
