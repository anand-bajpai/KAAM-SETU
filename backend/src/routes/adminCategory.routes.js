import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import {
  listCategoriesAdmin,
  getCategoryByIdAdmin,
  createCategory,
  updateCategory,
  setCategoryStatus,
} from "../controllers/category.controller.js";

/**
 * PHASE 9A — admin/super_admin only. super_admin always passes
 * `authorize("admin")` per its own rule; admins additionally need the
 * "manage_categories" permission on their adminProfile (see
 * ADMIN_PERMISSIONS in models/User.js — kept distinct from
 * "manage_services" since that permission already existed separately
 * in the pre-existing permission list; not collapsed into one to avoid
 * inventing a new permission architecture — spec section 7).
 *
 * Not city-scoped (unlike WorkerManagementPanel/BookingManagementPanel)
 * — the catalog is global, so any admin holding the permission can
 * manage it, same as manage_services/manage_categories imply platform-wide
 * scope elsewhere in this codebase.
 */
const router = Router();

router.use(protect, authorize("admin", "super_admin"), requirePermission("manage_categories"));

router.get("/", listCategoriesAdmin);
router.get("/:id", getCategoryByIdAdmin);
router.post("/", createCategory);
router.patch("/:id", updateCategory);
router.patch("/:id/status", setCategoryStatus);

export default router;
