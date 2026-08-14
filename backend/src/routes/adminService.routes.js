import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  listServicesAdmin,
  getServiceByIdAdmin,
  createService,
  updateService,
  setServiceStatus,
} from "../controllers/service.controller.js";

/**
 * PHASE 9A — admin/super_admin only. super_admin always passes
 * `authorize("admin")` per its own rule; admins additionally need the
 * "manage_services" permission on their adminProfile (see
 * ADMIN_PERMISSIONS in models/User.js).
 *
 * Not city-scoped (unlike WorkerManagementPanel/BookingManagementPanel)
 * — the catalog is global, so any admin holding the permission can
 * manage it.
 */
const router = Router();

router.use(protect, authorize("admin", "super_admin"), requirePermission("manage_services"));

router.get("/", listServicesAdmin);
router.get("/:id", getServiceByIdAdmin);
router.post("/", createService);
router.patch("/:id", updateService);
router.patch("/:id/status", setServiceStatus);

export default router;
