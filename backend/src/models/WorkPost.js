import mongoose from "mongoose";

/**
 * A worker's showcase post: photos (1 to 5) or one short video, linked to a
 * job they completed. Customers see a post only after an admin approves it.
 *
 * Media is stored as public Cloudinary assets, so the URLs can be shown in the
 * app. Customer names, phone numbers and addresses are never stored here.
 */
export const WORK_POST_STATUSES = ["pending", "approved", "rejected"];
export const WORK_MEDIA_KINDS = ["image", "video"];
export const WORK_POST_MAX_PHOTOS = 5;
export const WORK_POST_MAX_VIDEO_SECONDS = 60;

const mediaSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: WORK_MEDIA_KINDS, required: true },
    publicId: { type: String, required: true },
    url: { type: String, required: true },
    width: { type: Number },
    height: { type: Number },
    duration: { type: Number },
    format: { type: String, default: "" },
  },
  { _id: false }
);

const workPostSchema = new mongoose.Schema(
  {
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // One post per completed job: the unique index is what stops double posting.
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    category: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, index: true },
    caption: { type: String, trim: true, maxlength: 500, default: "" },
    media: {
      type: [mediaSchema],
      validate: {
        validator: (items) => items.length >= 1 && items.length <= WORK_POST_MAX_PHOTOS,
        message: "A post needs 1 to 5 media items",
      },
    },
    status: { type: String, enum: WORK_POST_STATUSES, default: "pending", index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { timestamps: true }
);

workPostSchema.index({ worker: 1, createdAt: -1 });
workPostSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model("WorkPost", workPostSchema);
