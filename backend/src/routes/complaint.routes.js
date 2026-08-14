import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { createComplaint, getMyComplaints, getComplaintById } from "../controllers/complaint.controller.js";

/**
 * PHASE 9C — customer/worker complaint routes, mounted at "/complaints"
 * (routes/index.js). Both a customer ("user") and a "worker" can raise
 * and view complaints tied to their own bookings — ownership is
 * enforced inside services/complaint.service.js, never trusted from
 * params/body. "/me" is registered before "/:complaintId" so it is
 * never swallowed by the param route.
 */
const router = Router();

router.use(protect, authorize("user", "worker"));

router.post("/", createComplaint);
router.get("/me", getMyComplaints);
router.get("/:complaintId", getComplaintById);

export default router;
