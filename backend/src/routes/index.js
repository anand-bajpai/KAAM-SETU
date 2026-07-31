import { Router } from "express";
import authRoutes from "./auth.routes.js";
import workerRoutes from "./worker.routes.js";
import bookingRoutes from "./booking.routes.js";
import reviewRoutes from "./review.routes.js";

const router = Router();

/**
 * Health/info root for the API. Future route modules
 * (workers, bookings, categories, reviews...) should be
 * created under src/routes and mounted here, e.g.:
 *
 *   import workerRoutes from "./worker.routes.js";
 *   router.use("/workers", workerRoutes);
 */
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "KaamSetu API v1 is running",
  });
});

router.use("/auth", authRoutes);
router.use("/workers", workerRoutes);
router.use("/bookings", bookingRoutes);
router.use("/reviews", reviewRoutes);

export default router;
