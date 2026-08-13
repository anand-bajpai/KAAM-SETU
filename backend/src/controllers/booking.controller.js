import Booking from "../models/Booking.js";
import User from "../models/User.js";

/**
 * POST /api/v1/bookings
 * User only. Creates a booking request aimed at a specific worker.
 * Worker must exist, be an actual "worker", and be verified —
 * otherwise a customer could book someone not yet approved.
 */
export async function createBooking(req, res, next) {
  try {
    const { workerId, category, description, address, city, scheduledFor } = req.body;

    if (!workerId || !category || !address || !city) {
      return res.status(400).json({
        success: false,
        message: "workerId, category, address and city are required",
      });
    }

    const worker = await User.findOne({ _id: workerId, role: "worker" });
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }
    if (!worker.workerProfile?.isVerified) {
      return res.status(400).json({ success: false, message: "This worker is not yet verified" });
    }

    const booking = await Booking.create({
      user: req.user._id,
      worker: workerId,
      category,
      description,
      address,
      city,
      scheduledFor,
    });

    res.status(201).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/my
 * User only. The customer's own booking history.
 */
export async function listMyBookings(req, res, next) {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate("worker", "name phone workerProfile")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings/assigned
 * Worker only. Jobs assigned to the logged-in worker, optionally
 * filtered by status (?status=pending to see new requests).
 */
export async function listAssignedBookings(req, res, next) {
  try {
    const filter = { worker: req.user._id };
    if (req.query.status) filter.status = req.query.status;

    const bookings = await Booking.find(filter)
      .populate("user", "name phone")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/bookings
 * Admin/super_admin only. Full oversight across every booking.
 */
export async function listAllBookings(req, res, next) {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.city) filter.city = req.query.city;

    const bookings = await Booking.find(filter)
      .populate("user", "name phone")
      .populate("worker", "name phone workerProfile")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: bookings.length, bookings });
  } catch (error) {
    next(error);
  }
}

/**
 * Shared helper — loads a booking and confirms the logged-in worker
 * is the one it's assigned to (admins/super_admins bypass this check).
 */
async function loadBookingForWorker(req, res) {
  const booking = await Booking.findById(req.params.id);
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  const isOwningWorker = booking.worker.toString() === req.user._id.toString();
  const isStaff = req.user.role === "admin" || req.user.role === "super_admin";
  if (!isOwningWorker && !isStaff) {
    res.status(403).json({ success: false, message: "This booking is not assigned to you" });
    return null;
  }
  return booking;
}

/**
 * PATCH /api/v1/bookings/:id/accept
 * Worker (or admin/super_admin) only. pending → accepted
 */
export async function acceptBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: `Cannot accept a booking in '${booking.status}' state` });
    }

    booking.status = "accepted";
    await booking.save();
    res.status(200).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/reject
 * Worker (or admin/super_admin) only. pending → rejected
 */
export async function rejectBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: `Cannot reject a booking in '${booking.status}' state` });
    }

    booking.status = "rejected";
    booking.statusReason = req.body.reason;
    await booking.save();
    res.status(200).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/start
 * Worker (or admin/super_admin) only. accepted → in_progress
 */
export async function startBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "accepted") {
      return res.status(400).json({ success: false, message: `Cannot start a booking in '${booking.status}' state` });
    }

    booking.status = "in_progress";
    await booking.save();
    res.status(200).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/complete
 * Worker (or admin/super_admin) only. in_progress → completed
 */
export async function completeBooking(req, res, next) {
  try {
    const booking = await loadBookingForWorker(req, res);
    if (!booking) return;

    if (booking.status !== "in_progress") {
      return res.status(400).json({ success: false, message: `Cannot complete a booking in '${booking.status}' state` });
    }

    booking.status = "completed";
    booking.completedAt = new Date();
    if (req.body.price !== undefined) booking.price = req.body.price;
    await booking.save();

    await User.findByIdAndUpdate(booking.worker, { $inc: { "workerProfile.completedJobs": 1 } });

    res.status(200).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/bookings/:id/cancel
 * User only (the customer who created it). Only allowed before the
 * job is actually underway, so a worker can't get cancelled on mid-job.
 */
export async function cancelBooking(req, res, next) {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, user: req.user._id });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    if (!["pending", "accepted"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot cancel a booking in '${booking.status}' state` });
    }

    booking.status = "cancelled";
    booking.statusReason = req.body.reason;
    await booking.save();
    res.status(200).json({ success: true, booking });
  } catch (error) {
    next(error);
  }
}
