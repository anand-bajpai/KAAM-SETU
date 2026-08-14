import { Router } from "express";
import { listCategories, getCategoryById } from "../controllers/category.controller.js";

/**
 * PHASE 9A — public, read-only. No login required. Active categories
 * only (spec section 4/12) — admin CRUD lives in adminCategory.routes.js,
 * mounted separately under "/admin/categories" (same "/admin/*"
 * convention routes/index.js already uses for financialReport.routes.js
 * and adminBooking.routes.js).
 */
const router = Router();

router.get("/", listCategories);
router.get("/:id", getCategoryById);

export default router;
