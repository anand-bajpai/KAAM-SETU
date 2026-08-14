import mongoose from "mongoose";

/**
 * A review is always tied to one specific completed booking — this is
 * what stops a customer from reviewing a worker they never actually
 * booked, and caps them at exactly one review per job (the unique
 * index on `booking` below).
 */
const reviewSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000 },

    /**
     * Soft-hide flag for admin moderation (see review.service.js
     * moderateReview). Hidden reviews are excluded from the public
     * listing AND from the worker's rating/reviewCount recalculation,
     * but the row itself is never deleted.
     */
    isVisible: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Public "GET /reviews/worker/:workerId" listing (newest/highest/lowest,
// filtered to isVisible) without a full collection scan.
reviewSchema.index({ worker: 1, isVisible: 1, createdAt: -1 });
// "GET /reviews/me" — a user's own review history, newest first.
reviewSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("Review", reviewSchema);
