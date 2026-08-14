import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  listAdminComplaints,
  getAdminComplaintById,
  assignComplaint,
  updateComplaintStatus,
  updateComplaintPriority,
  resolveComplaint,
} from "../controllers/adminComplaint.controller.js";

/**
 * PHASE 9C — admin complaint/dispute management, mounted at
 * "/admin/complaints" (same "/admin/*" convention as
 * routes/adminBooking.routes.js / routes/adminService.routes.js).
 *
 * Every route requires: authenticated (protect) + role admin/super_admin
 * (authorize — super_admin always passes regardless of the listed
 * roles) + the "manage_complaints" permission (requirePermission —
 * super_admin bypasses this too, see User.hasPermission). Applied once
 * at the router level rather than repeated per-route.
 */
const router = Router();

router.use(protect, authorize("admin"), requirePermission("manage_complaints"));

router.get("/", listAdminComplaints);
router.get("/:complaintId", getAdminComplaintById);
router.patch("/:complaintId/assign", assignComplaint);
router.patch("/:complaintId/status", updateComplaintStatus);
router.patch("/:complaintId/priority", updateComplaintPriority);
router.patch("/:complaintId/resolve", resolveComplaint);

export default router;
