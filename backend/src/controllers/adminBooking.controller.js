import * as adminBookingService from "../services/adminBooking.service.js";

/**
 * PHASE 9B — admin booking operations + worker reassignment. Every
 * handler here just parses the request, calls the service, and maps a
 * thrown ServiceError to its `.status` — all business logic
 * (scope enforcement, worker eligibility, notification fan-out) lives
 * in services/adminBooking.service.js. Same thin-controller/fat-service
 * split as controllers/category.controller.js.
 *
 * GET /admin/bookings/:bookingId/matching-workers is intentionally NOT
 * duplicated here — it already exists (Phase 8,
 * controllers/booking.controller.js#getBookingMatchingWorkers) and
 * stays wired exactly where it already was in routes/adminBooking.routes.js.
 */
function handleServiceError(error, next) {
  if (error instanceof adminBookingService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * GET /api/v1/admin/bookings
 * admin (with manage_bookings permission) / super_admin only.
 * Paginated, filterable, searchable — see spec sections 2-5.
 */
export async function listAdminBookings(req, res, next) {
  try {
    const { bookings, pagination } = await adminBookingService.getAdminBookings(req.user, req.query);
    res.status(200).json({ success: true, bookings, pagination });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/bookings/:bookingId
 */
export async function getAdminBookingById(req, res, next) {
  try {
    const booking = await adminBookingService.getAdminBookingById(req.user, req.params.bookingId);
    res.status(200).json({ success: true, booking });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/bookings/:bookingId/assign-worker
 * Body: { workerId }. Handles both first-time admin assignment and
 * reassignment away from an existing worker — see
 * services/adminBooking.service.js#assignWorkerToBooking for why
 * those are the same code path in this codebase.
 */
export async function assignWorker(req, res, next) {
  try {
    const { workerId } = req.body;
    if (!workerId) {
      return res.status(400).json({ success: false, message: "workerId is required" });
    }

    const { booking, isReassignment } = await adminBookingService.assignWorkerToBooking(
      req.user,
      req.params.bookingId,
      workerId
    );

    res.status(200).json({
      success: true,
      message: isReassignment ? "Worker reassigned" : "Worker assigned",
      booking,
    });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/bookings/:bookingId/cancel
 * Body: { reason? }. Operational cancellation only — never touches
 * payment/commission state (spec sections 21-23).
 */
export async function cancelAdminBooking(req, res, next) {
  try {
    const booking = await adminBookingService.cancelBookingAsAdmin(
      req.user,
      req.params.bookingId,
      req.body?.reason
    );
    res.status(200).json({ success: true, booking });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}
