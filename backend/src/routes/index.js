import { Router } from "express";

const router = Router();

/**
 * Health/info root for the API. Future route modules
 * (auth, workers, bookings, categories, reviews...) should be
 * created under src/routes and mounted here, e.g.:
 *
 *   import workerRoutes from "./worker.routes.js";
 *   router.use("/workers", workerRoutes);
 */
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "KaamSetu API v1 is running",
    docs: "No public API routes are implemented yet — landing page phase only.",
  });
});

export default router;
