import * as categoryService from "../services/category.service.js";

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
 * GET /api/v1/categories
 * Public. Always active-only — normal users/workers never see a
 * deactivated category here (spec section 4/12).
 */
export async function listCategories(req, res, next) {
  try {
    const { search } = req.query;
    const categories = await categoryService.listCategories({ includeInactive: false, search });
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
    const category = await categoryService.getCategoryById(req.params.id, { includeInactive: false });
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
    res.status(200).json({ success: true, category });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
