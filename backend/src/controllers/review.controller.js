import Review from "../models/Review.js";
import Booking from "../models/Booking.js";
import User from "../models/User.js";

/**
 * Recomputes a worker's average rating from all their reviews and
 * saves it to workerProfile.rating. Called after every new review so
 * the number shown on the public listing stays accurate.
 */
async function recalculateWorkerRating(workerId) {
  const result = await Review.aggregate([
    { $match: { worker: workerId } },
    { $group: { _id: "$worker", avgRating: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  const avgRating = result[0]?.avgRating || 0;
  await User.findByIdAndUpdate(workerId, {
    "workerProfile.rating": Math.round(avgRating * 10) / 10,
  });
}

/**
 * POST /api/v1/reviews
 * User only. Can only review a booking that:
 *   - belongs to them
 *   - is "completed"
 *   - hasn't already been reviewed
 */
export async function createReview(req, res, next) {
  try {
    const { bookingId, rating, comment } = req.body;

    if (!bookingId || !rating) {
      return res.status(400).json({ success: false, message: "bookingId and rating are required" });
    }
    if (rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: "rating must be between 1 and 5" });
    }

    const booking = await Booking.findOne({ _id: bookingId, user: req.user._id });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }
    if (booking.status !== "completed") {
      return res.status(400).json({ success: false, message: "You can only review a completed booking" });
    }

    const existing = await Review.findOne({ booking: bookingId });
    if (existing) {
      return res.status(409).json({ success: false, message: "This booking has already been reviewed" });
    }

    const review = await Review.create({
      booking: bookingId,
      user: req.user._id,
      worker: booking.worker,
      rating,
      comment,
    });

    await recalculateWorkerRating(booking.worker);

    res.status(201).json({ success: true, review });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/reviews/worker/:workerId
 * Public — shown on a worker's profile page for customers to browse
 * before booking.
 */
export async function listWorkerReviews(req, res, next) {
  try {
    const reviews = await Review.find({ worker: req.params.workerId })
      .populate("user", "name")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: reviews.length, reviews });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/reviews/my
 * User only. Reviews the logged-in customer has written.
 */
export async function listMyReviews(req, res, next) {
  try {
    const reviews = await Review.find({ user: req.user._id })
      .populate("worker", "name workerProfile")
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: reviews.length, reviews });
  } catch (error) {
    next(error);
  }
}
