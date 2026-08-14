import * as complaintService from "../services/complaint.service.js";

/**
 * PHASE 9C — customer/worker-facing complaint endpoints. Every handler
 * here just parses the request, calls the service, and maps a thrown
 * ServiceError to its `.status` — all business logic (ownership
 * checks, duplicate detection, notification fan-out) lives in
 * services/complaint.service.js. Same thin-controller/fat-service
 * split as controllers/adminBooking.controller.js.
 */
function handleServiceError(error, next) {
  if (error instanceof complaintService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * POST /api/v1/complaints
 * user or worker. Body: { bookingId, subject, description, category }.
 */
export async function createComplaint(req, res, next) {
  try {
    const { bookingId, subject, description, category } = req.body || {};
    const complaint = await complaintService.createComplaint(req.user, {
      bookingId,
      subject,
      description,
      category,
    });
    res.status(201).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/complaints/me
 * Returns only complaints belonging to the logged-in user/worker.
 * Supports page/limit/status.
 */
export async function getMyComplaints(req, res, next) {
  try {
    const { complaints, pagination } = await complaintService.getMyComplaints(req.user, req.query);
    res.status(200).json({ success: true, complaints, pagination });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/complaints/:complaintId
 * Customer: own complaints only. Worker: complaints related to them only.
 */
export async function getComplaintById(req, res, next) {
  try {
    const complaint = await complaintService.getComplaintForActor(req.user, req.params.complaintId);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

export default { createComplaint, getMyComplaints, getComplaintById };
