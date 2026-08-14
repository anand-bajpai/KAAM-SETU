import mongoose from "mongoose";
import Service from "../models/Service.js";
import Category from "../models/Category.js";

/**
 * ============================================================
 * SERVICE (OFFERING) SERVICE — PHASE 9A
 * ============================================================
 *
 * All service-catalog business logic lives here —
 * controllers/service.controller.js stays a thin HTTP-shaped wrapper
 * around these functions, same split as services/review.service.js /
 * services/category.service.js.
 *
 * A small, typed error (`ServiceError`) is thrown for anything that
 * should map to a specific HTTP status other than 500 — the controller
 * reads `error.status` and responds accordingly, so this file never
 * touches `res` directly.
 *
 * Named `service.service.js` (matching the "Service" model it wraps) —
 * distinct from the generic "service layer" pattern every *.service.js
 * file in this folder follows.
 * ============================================================
 */

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const MAX_NAME_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 2000;

/**
 * Derives a URL-safe slug from a service name. Not client-supplied —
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

function validateBasePrice(basePrice) {
  const price = Number(basePrice);
  if (basePrice === undefined || basePrice === null || basePrice === "" || Number.isNaN(price)) {
    throw new ServiceError(400, "basePrice is required and must be a number");
  }
  if (price < 0) {
    throw new ServiceError(400, "basePrice must be >= 0");
  }
  return price;
}

async function assertCategoryExists(categoryId) {
  if (!categoryId || !mongoose.isValidObjectId(categoryId)) {
    throw new ServiceError(400, "A valid category is required");
  }
  const category = await Category.findById(categoryId).lean();
  if (!category) {
    throw new ServiceError(404, "Category not found");
  }
  return category;
}

/**
 * GET /services (public) and GET /admin/services (admin).
 * `includeInactive` is only ever passed as true from the admin route —
 * the public route always omits it, so normal users/workers only ever
 * see active services (spec section 4/12).
 */
export async function listServices({ includeInactive = false, search, category, isActive } = {}) {
  const filter = includeInactive ? {} : { isActive: true };

  if (includeInactive && typeof isActive === "boolean") {
    filter.isActive = isActive;
  }

  if (search && search.trim()) {
    filter.name = { $regex: search.trim(), $options: "i" };
  }
  if (category && mongoose.isValidObjectId(category)) {
    filter.category = category;
  }

  const services = await Service.find(filter)
    .populate("category", "name slug isActive")
    .sort({ name: 1 })
    .lean();

  return services;
}

/**
 * GET /services/:id (public) and GET /admin/services/:id (admin).
 * Public callers never see an inactive service — it 404s exactly like
 * a nonexistent one, so service existence isn't leaked either way.
 */
export async function getServiceById(serviceId, { includeInactive = false } = {}) {
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new ServiceError(404, "Service not found");
  }

  const service = await Service.findById(serviceId).populate("category", "name slug isActive").lean();
  if (!service || (!includeInactive && !service.isActive)) {
    throw new ServiceError(404, "Service not found");
  }

  return service;
}

/**
 * POST /admin/services — admin/super_admin only (route-level
 * authorize + requirePermission("manage_services")). `createdBy` is
 * always `actingUser._id` — never trusted from the request body.
 */
export async function createService({ actingUser, name, description, category, basePrice }) {
  validateName(name);
  validateDescription(description);
  const price = validateBasePrice(basePrice);
  await assertCategoryExists(category);

  const slug = slugify(name);
  if (!slug) {
    throw new ServiceError(400, "name must contain at least one letter or number");
  }

  const existing = await Service.findOne({ $or: [{ slug }, { name: name.trim() }] });
  if (existing) {
    throw new ServiceError(409, "A service with this name already exists");
  }

  const service = await Service.create({
    name: name.trim(),
    slug,
    description: description ? description.trim() : "",
    category,
    basePrice: price,
    createdBy: actingUser._id,
  });

  return service.populate("category", "name slug isActive");
}

/**
 * PATCH /admin/services/:id — name/description/category/basePrice.
 * Renaming regenerates the slug (with the same duplicate check as
 * create) so slug and name never drift apart; `isActive` is
 * intentionally NOT editable here — use setServiceStatus below (spec
 * section 4 keeps activate/deactivate as its own explicit action).
 */
export async function updateService({ actingUser, serviceId, name, description, category, basePrice }) {
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new ServiceError(404, "Service not found");
  }

  const service = await Service.findById(serviceId);
  if (!service) {
    throw new ServiceError(404, "Service not found");
  }

  if (name !== undefined) {
    validateName(name);
    const slug = slugify(name);
    if (!slug) {
      throw new ServiceError(400, "name must contain at least one letter or number");
    }

    const existing = await Service.findOne({
      _id: { $ne: service._id },
      $or: [{ slug }, { name: name.trim() }],
    });
    if (existing) {
      throw new ServiceError(409, "A service with this name already exists");
    }

    service.name = name.trim();
    service.slug = slug;
  }

  if (description !== undefined) {
    validateDescription(description);
    service.description = description ? description.trim() : "";
  }

  if (category !== undefined) {
    await assertCategoryExists(category);
    service.category = category;
  }

  if (basePrice !== undefined) {
    service.basePrice = validateBasePrice(basePrice);
  }

  service.updatedBy = actingUser._id;
  await service.save();

  return service.populate("category", "name slug isActive");
}

/**
 * PATCH /admin/services/:id/status — soft activate/deactivate only.
 * Never a hard delete (spec section 9) — historical bookings that
 * reference this service (directly, or via its category name) remain
 * valid either way, and a deactivated service simply stops appearing
 * in normal user browsing/booking selection.
 */
export async function setServiceStatus({ actingUser, serviceId, isActive }) {
  if (typeof isActive !== "boolean") {
    throw new ServiceError(400, "isActive must be true or false");
  }
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new ServiceError(404, "Service not found");
  }

  const service = await Service.findById(serviceId);
  if (!service) {
    throw new ServiceError(404, "Service not found");
  }

  service.isActive = isActive;
  service.updatedBy = actingUser._id;
  await service.save();

  return service.populate("category", "name slug isActive");
}

export default {
  slugify,
  listServices,
  getServiceById,
  createService,
  updateService,
  setServiceStatus,
};
