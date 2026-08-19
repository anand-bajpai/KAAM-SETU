import { Router } from "express";
import { getHealth, getReadiness } from "../controllers/healthController.js";

const router = Router();

// GET /api/v1/health — liveness (see healthController.js for the
// liveness-vs-readiness distinction).
router.get("/", getHealth);

// GET /api/v1/health/ready — readiness (checks DB connectivity).
router.get("/ready", getReadiness);

export default router;
