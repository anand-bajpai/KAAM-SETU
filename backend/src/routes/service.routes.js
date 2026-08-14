import { Router } from "express";
import { listServices, getServiceById } from "../controllers/service.controller.js";

/**
 * PHASE 9A — public, read-only. No login required. Active services
 * only (spec section 4/12) — admin CRUD lives in adminService.routes.js,
 * mounted separately under "/admin/services" (same "/admin/*"
 * convention routes/index.js already uses for financialReport.routes.js
 * and adminBooking.routes.js).
 */
const router = Router();

router.get("/", listServices);
router.get("/:id", getServiceById);

export default router;
