import * as categoryService from "../services/category.service.js";
import * as cacheService from "../services/cacheService.js";
import { TTL, CacheKeys } from "../constants/cacheKeys.js";

/**
 * Every handler below just parses the request, calls the service, and
 * maps a thrown ServiceError to its `.status`. All validation/duplicate
 * checks live in services/category.service.js — this file intentionally
 * stays thin (same split as controllers/review.controller.js).
 */
function handleServiceError(error, next) {
  if (error instanceof categoryService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * PHASE 13A — see service.controller.js#invalidateServiceCaches for
 * the full rationale; identical pattern applied to categories.
 */
async function invalidateCategoryCaches(categoryId) {
  await Promise.all([
    cacheService.deleteByPattern(CacheKeys.categoryListPattern()),
    categoryId ? cacheService.del(CacheKeys.categoryDetail(categoryId)) : Promise.resolve(),
  ]);
}

/**
 * GET /api/v1/categories
 * Public. Always active-only — normal users/workers never see a
 * deactivated category here (spec section 4/12).
 */
export async function listCategories(req, res, next) {
  try {
    const { search } = req.query;

    const cacheKey = CacheKeys.categoryList({ search });
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, categories: cached });
    }

    const categories = await categoryService.listCategories({ includeInactive: false, search });
    await cacheService.set(cacheKey, categories, TTL.CATEGORY_LIST);
    res.status(200).json({ success: true, categories });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/categories/:id
 * Public. Active-only — an inactive category 404s the same as a
 * nonexistent one.
 */
export async function getCategoryById(req, res, next) {
  try {
    const cacheKey = CacheKeys.categoryDetail(req.params.id);
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, category: cached });
    }

    const category = await categoryService.getCategoryById(req.params.id, { includeInactive: false });
    await cacheService.set(cacheKey, category, TTL.CATEGORY_DETAIL);
    res.status(200).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/categories
 * admin/super_admin only (route-level authorize + requirePermission).
 * Includes inactive categories so admins can find/reactivate them.
 */
export async function listCategoriesAdmin(req, res, next) {
  try {
    const { search, isActive } = req.query;
    const categories = await categoryService.listCategories({
      includeInactive: true,
      search,
      isActive: isActive === undefined ? undefined : isActive === "true",
    });
    res.status(200).json({ success: true, categories });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/categories/:id
 * admin/super_admin only. Includes inactive categories (needed to open
 * a deactivated category for editing/reactivation).
 */
export async function getCategoryByIdAdmin(req, res, next) {
  try {
    const category = await categoryService.getCategoryById(req.params.id, { includeInactive: true });
    res.status(200).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * POST /api/v1/admin/categories
 * admin/super_admin only. `createdBy` is always req.user._id — never
 * accepted from the request body (spec section 8).
 */
export async function createCategory(req, res, next) {
  try {
    const { name, description, icon } = req.body;
    const category = await categoryService.createCategory({
      actingUser: req.user,
      name,
      description,
      icon,
    });
    await invalidateCategoryCaches(category?._id);
    res.status(201).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/categories/:id
 * admin/super_admin only. name/description/icon only — isActive is
 * changed exclusively via the /status endpoint below.
 */
export async function updateCategory(req, res, next) {
  try {
    const { name, description, icon } = req.body;
    const category = await categoryService.updateCategory({
      actingUser: req.user,
      categoryId: req.params.id,
      name,
      description,
      icon,
    });
    await invalidateCategoryCaches(category?._id || req.params.id);
    res.status(200).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/categories/:id/status
 * admin/super_admin only. Soft activate/deactivate — never a hard
 * delete (spec section 9).
 */
export async function setCategoryStatus(req, res, next) {
  try {
    const { isActive } = req.body;
    const category = await categoryService.setCategoryStatus({
      actingUser: req.user,
      categoryId: req.params.id,
      isActive,
    });
    await invalidateCategoryCaches(category?._id || req.params.id);
    res.status(200).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
