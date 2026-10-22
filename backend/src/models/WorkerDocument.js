import mongoose from "mongoose";

/**
 * Documents a worker uploads so an admin can verify them.
 *
 * Kept in its own collection (not inside User.workerProfile) on purpose:
 * worker profiles are returned by public discovery endpoints, and identity
 * documents must never ride along on those responses.
 *
 * Files are uploaded to Cloudinary as PRIVATE assets. Only the public_id is
 * stored, so a document cannot be opened from a plain URL — admin review
 * will build a short-lived signed URL from it.
 *
 * One row per (worker, docType): uploading the same type again replaces it.
 */
export const WORKER_DOCUMENT_TYPES = ["aadhaar", "pan", "certificate"];

const workerDocumentSchema = new mongoose.Schema(
  {
    worker: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    docType: { type: String, enum: WORKER_DOCUMENT_TYPES, required: true },
    publicId: { type: String, required: true },
    resourceType: { type: String, default: "image" },
    format: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

workerDocumentSchema.index({ worker: 1, docType: 1 }, { unique: true });

export default mongoose.model("WorkerDocument", workerDocumentSchema);
