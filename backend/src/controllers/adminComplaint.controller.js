import * as complaintService from "../services/complaint.service.js";

/**
 * PHASE 9C — admin complaint/dispute operations. Thin wrapper around
 * services/complaint.service.js, same split as
 * controllers/adminBooking.controller.js. Route-level middleware
 * (protect + authorize("admin") + requirePermission("manage_complaints"))
 * already guarantees only an authorized admin/super_admin reaches these
 * handlers — city-scope enforcement happens inside the service.
 */
function handleServiceError(error, next) {
  if (error instanceof complaintService.ServiceError) {
    return { status: error.status, message: error.message };
  }
  next(error);
  return null;
}

/**
 * GET /api/v1/admin/complaints
 * Filters: status, priority, category, assignedTo, city, date. Paginated.
 */
export async function listAdminComplaints(req, res, next) {
  try {
    const { complaints, pagination } = await complaintService.getAdminComplaints(req.user, req.query);
    res.status(200).json({ success: true, complaints, pagination });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * GET /api/v1/admin/complaints/:complaintId
 */
export async function getAdminComplaintById(req, res, next) {
  try {
    const complaint = await complaintService.getAdminComplaintById(req.user, req.params.complaintId);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/complaints/:complaintId/assign
 * Body: { adminId }.
 */
export async function assignComplaint(req, res, next) {
  try {
    const { adminId } = req.body || {};
    if (!adminId) {
      return res.status(400).json({ success: false, message: "adminId is required" });
    }
    const complaint = await complaintService.assignComplaint(req.user, req.params.complaintId, adminId);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/complaints/:complaintId/status
 * Body: { status }.
 */
export async function updateComplaintStatus(req, res, next) {
  try {
    const { status } = req.body || {};
    const complaint = await complaintService.updateComplaintStatus(req.user, req.params.complaintId, status);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/complaints/:complaintId/priority
 * Body: { priority }.
 */
export async function updateComplaintPriority(req, res, next) {
  try {
    const { priority } = req.body || {};
    const complaint = await complaintService.updateComplaintPriority(req.user, req.params.complaintId, priority);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

/**
 * PATCH /api/v1/admin/complaints/:complaintId/resolve
 * Body: { resolution }.
 */
export async function resolveComplaint(req, res, next) {
  try {
    const { resolution } = req.body || {};
    const complaint = await complaintService.resolveComplaint(req.user, req.params.complaintId, resolution);
    res.status(200).json({ success: true, complaint });
  } catch (error) {
    const mapped = handleServiceError(error, next);
    if (mapped) res.status(mapped.status).json({ success: false, message: mapped.message });
  }
}

export default {
  listAdminComplaints,
  getAdminComplaintById,
  assignComplaint,
  updateComplaintStatus,
  updateComplaintPriority,
  resolveComplaint,
};
