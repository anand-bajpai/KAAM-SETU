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
  },
  { timestamps: true }
);

reviewSchema.index({ worker: 1 });

export default mongoose.model("Review", reviewSchema);
