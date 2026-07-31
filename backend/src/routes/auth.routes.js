import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  register,
  registerWorker,
  login,
  getMe,
  createStaff,
} from "../controllers/auth.controller.js";

const router = Router();

// Public
router.post("/register", register); // customers
router.post("/register-worker", registerWorker); // service providers
router.post("/login", login); // any role

// Authenticated
router.get("/me", protect, getMe);

// Admin / super_admin only — creates "worker", "user", or (super_admin-only) "admin" accounts
router.post("/staff", protect, authorize("admin"), createStaff);

export default router;
