import * as serviceService from "../services/service.service.js";
import * as cacheService from "../services/cacheService.js";
import { TTL, CacheKeys } from "../constants/cacheKeys.js";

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
 * PHASE 13A — invalidate every cached view that could now be stale
 * after a create/update/status change. Every filtered list variant
 * (search/category combinations) is cached under the same
 * "services:list:*" namespace, so a single create/update can't be
 * matched back to only the list keys it affects — deleteByPattern()
 * clears the whole namespace instead (spec section 13: "invalidate
 * relevant service cache"). Best-effort: if Redis is down this is a
 * no-op, and TTL.SERVICE_LIST/DETAIL (60s/120s) bounds how stale an
 * uninvalidated entry can ever get regardless.
 */
async function invalidateServiceCaches(serviceId) {
  await Promise.all([
    cacheService.deleteByPattern(CacheKeys.serviceListPattern()),
    serviceId ? cacheService.del(CacheKeys.serviceDetail(serviceId)) : Promise.resolve(),
  ]);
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

    // PHASE 13A — read-heavy, public, unauthenticated list. Cache
    // miss/Redis-unavailable both fall straight through to Mongo
    // below (cacheService.get() never throws) — see
    // services/cacheService.js for the full graceful-degradation
    // contract.
    const cacheKey = CacheKeys.serviceList({ search, category });
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, services: cached });
    }

    const services = await serviceService.listServices({ includeInactive: false, search, category });
    await cacheService.set(cacheKey, services, TTL.SERVICE_LIST);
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
    const cacheKey = CacheKeys.serviceDetail(req.params.id);
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, service: cached });
    }

    const service = await serviceService.getServiceById(req.params.id, { includeInactive: false });
    await cacheService.set(cacheKey, service, TTL.SERVICE_DETAIL);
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
    await invalidateServiceCaches(service?._id);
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
    await invalidateServiceCaches(service?._id || req.params.id);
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
    await invalidateServiceCaches(service?._id || req.params.id);
    res.status(200).json({ success: true, service });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
