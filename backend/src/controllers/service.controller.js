import * as serviceService from "../services/service.service.js";

/**
 * Every handler below just parses the request, calls the service, and
 * maps a thrown ServiceError to its `.status`. All validation/duplicate
 * checks live in services/service.service.js — this file intentionally
 * stays thin (same split as controllers/review.controller.js).
 */
function handleServiceError(error, next) {
  if (error instanceof serviceService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * GET /api/v1/services
 * Public. Always active-only — normal users/workers never see a
 * deactivated service here (spec section 4/12). Optional ?category=
 * filters to one Category id.
 */
export async function listServices(req, res, next) {
  try {
    const { search, category } = req.query;
    const services = await serviceService.listServices({ includeInactive: false, search, category });
    res.status(200).json({ success: true, services });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/services/:id
 * Public. Active-only — an inactive service 404s the same as a
 * nonexistent one.
 */
export async function getServiceById(req, res, next) {
  try {
    const service = await serviceService.getServiceById(req.params.id, { includeInactive: false });
    res.status(200).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/services
 * admin/super_admin only (route-level authorize + requirePermission).
 * Includes inactive services so admins can find/reactivate them.
 */
export async function listServicesAdmin(req, res, next) {
  try {
    const { search, category, isActive } = req.query;
    const services = await serviceService.listServices({
      includeInactive: true,
      search,
      category,
      isActive: isActive === undefined ? undefined : isActive === "true",
    });
    res.status(200).json({ success: true, services });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/services/:id
 * admin/super_admin only. Includes inactive services (needed to open a
 * deactivated service for editing/reactivation).
 */
export async function getServiceByIdAdmin(req, res, next) {
  try {
    const service = await serviceService.getServiceById(req.params.id, { includeInactive: true });
    res.status(200).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * POST /api/v1/admin/services
 * admin/super_admin only. `createdBy` is always req.user._id — never
 * accepted from the request body (spec section 8).
 */
export async function createService(req, res, next) {
  try {
    const { name, description, category, basePrice } = req.body;
    const service = await serviceService.createService({
      actingUser: req.user,
      name,
      description,
      category,
      basePrice,
    });
    res.status(201).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/services/:id
 * admin/super_admin only. name/description/category/basePrice only —
 * isActive is changed exclusively via the /status endpoint below.
 */
export async function updateService(req, res, next) {
  try {
    const { name, description, category, basePrice } = req.body;
    const service = await serviceService.updateService({
      actingUser: req.user,
      serviceId: req.params.id,
      name,
      description,
      category,
      basePrice,
    });
    res.status(200).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/services/:id/status
 * admin/super_admin only. Soft activate/deactivate — never a hard
 * delete (spec section 9).
 */
export async function setServiceStatus(req, res, next) {
  try {
    const { isActive } = req.body;
    const service = await serviceService.setServiceStatus({
      actingUser: req.user,
      serviceId: req.params.id,
      isActive,
    });
    res.status(200).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
