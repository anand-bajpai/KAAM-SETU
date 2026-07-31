import User from "../models/User.js";

/**
 * GET /api/v1/workers
 * Admin/super_admin only. Lists all worker accounts, with optional
 * filters so an admin dashboard can build a "pending approvals" tab.
 *
 *   ?verified=false  → workers awaiting approval
 *   ?city=Mumbai     → workers in a specific city
 */
export async function listWorkers(req, res, next) {
  try {
    const { verified, city } = req.query;
    const filter = { role: "worker" };

    if (verified === "true") filter["workerProfile.isVerified"] = true;
    if (verified === "false") filter["workerProfile.isVerified"] = false;
    if (city) filter["workerProfile.city"] = city;

    const workers = await User.find(filter).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/workers/public
 * Public — what customers see when browsing. Only verified AND
 * available workers, and only the fields relevant to a customer
 * (no email/phone/createdBy — that's not their business to see here).
 */
export async function listPublicWorkers(req, res, next) {
  try {
    const { category, city } = req.query;
    const filter = {
      role: "worker",
      "workerProfile.isVerified": true,
      "workerProfile.isAvailable": true,
    };

    if (category) filter["workerProfile.categories"] = category;
    if (city) filter["workerProfile.city"] = city;

    const workers = await User.find(filter).select("name workerProfile");
    res.status(200).json({ success: true, count: workers.length, workers });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/workers/:id/verify
 * Admin/super_admin only. Approves a pending worker so they start
 * showing up in the public listing above.
 */
export async function verifyWorker(req, res, next) {
  try {
    const worker = await User.findOne({ _id: req.params.id, role: "worker" });

    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    worker.workerProfile.isVerified = true;
    await worker.save();

    res.status(200).json({ success: true, message: "Worker verified", worker });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/workers/:id/reject
 * Admin/super_admin only. Deactivates a worker application instead of
 * silently deleting it — keeps a record, and the account can be
 * reactivated later if it was a mistake.
 */
export async function rejectWorker(req, res, next) {
  try {
    const worker = await User.findOne({ _id: req.params.id, role: "worker" });

    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    worker.isActive = false;
    await worker.save();

    res.status(200).json({ success: true, message: "Worker application rejected", worker });
  } catch (error) {
    next(error);
  }
}
