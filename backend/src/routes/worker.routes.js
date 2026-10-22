import { Router } from "express";
import { protect, authorize, requirePermission } from "../middleware/auth.js";
import { uploadSingleDocument } from "../middleware/upload.js";
import {
  listWorkers,
  listPublicWorkers,
  getWorkerById,
  getWorkerStats,
  verifyWorker,
  rejectWorker,
  suspendWorker,
  updateMyAvailability,
  updateMyProfile,
  searchWorkers,
  getMatchingWorkers,
  getWorkerProfileById,
  listMyDocuments,
  uploadMyDocument,
  listWorkerDocuments,
} from "../controllers/worker.controller.js";

const router = Router();

// Public — customers browsing approved workers (no login needed)
router.get("/public", listPublicWorkers);

// PHASE 8 — public worker discovery. Declared BEFORE "/stats", "/",
// and "/:id" below so Express never matches "search"/"match"/"profile"
// as a worker id or falls through to the admin-only list.
router.get("/search", searchWorkers);
router.get("/match", getMatchingWorkers);
router.get("/profile/:id", getWorkerProfileById);

// Admin / super_admin only — declared BEFORE "/:id" below so Express
// doesn't match "stats" as a worker id.
router.get("/stats", protect, authorize("admin"), requirePermission("manage_workers"), getWorkerStats);

// Admin / super_admin only — full worker list with status/city/category/availability filters
router.get("/", protect, authorize("admin"), requirePermission("manage_workers"), listWorkers);

// Worker self-service — must be declared BEFORE the "/:id" routes below, since
// Express matches "/me" against "/:id" otherwise (both are single path segments).
router.patch("/me/availability", protect, authorize("worker"), updateMyAvailability);
router.patch("/me", protect, authorize("worker"), updateMyProfile);

// Verification documents (Aadhaar, PAN, certificate). Auth runs before the
// file is read, so anonymous requests never stream data to memory.
router.get("/me/documents", protect, authorize("worker"), listMyDocuments);
router.post("/me/documents", protect, authorize("worker"), uploadSingleDocument, uploadMyDocument);

// Worker details — visibility rules (own profile / managed city / public
// fields only) are enforced inside the controller since they differ per role.
router.get("/:id", protect, getWorkerById);

// Worker verification workflow — super_admin always allowed (see authorize()),
// admins additionally need the "verify_workers" permission on their adminProfile.
// Every transition is validated against the VERIFICATION_TRANSITIONS state
// machine in the controller (e.g. pending -> approved directly is rejected).
// Admin view of a worker's uploaded verification documents (city-scoped in the controller).
router.get("/:id/documents", protect, authorize("admin"), requirePermission("manage_workers"), listWorkerDocuments);

router.patch("/:id/verification", protect, authorize("admin"), requirePermission("verify_workers"), verifyWorker);

// Backward-compatible aliases — same handlers as above, kept so any existing
// caller (e.g. current frontend) doesn't break. Not duplicated logic, just
// additional route names pointing at the same controller functions.
router.patch("/:id/verify", protect, authorize("admin"), requirePermission("verify_workers"), verifyWorker);
router.patch("/:id/reject", protect, authorize("admin"), requirePermission("verify_workers"), rejectWorker);
router.patch("/:id/suspend", protect, authorize("admin"), requirePermission("verify_workers"), suspendWorker);

export default router;
