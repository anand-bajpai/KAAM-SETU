import multer from "multer";

/**
 * ============================================================
 * IMAGE UPLOAD MIDDLEWARE — PHASE 14F
 * ============================================================
 *
 * Memory storage only — the file buffer is streamed straight to
 * Cloudinary (see uploadProfilePhoto in auth.controller.js) and
 * never written to local disk or persisted as binary in MongoDB.
 *
 * - MIME type allow-list: only real image types. Rejects anything
 *   else (including executables renamed with an image extension —
 *   multer's fileFilter checks the declared MIME type from the
 *   multipart stream, not the filename).
 * - 5MB size limit — reasonable for a profile photo, small enough
 *   to not be a DoS vector.
 * - Filename is never trusted/used for storage — Cloudinary is
 *   given a fixed public_id (the user's own id) instead, so there
 *   is no path traversal / unsafe-filename surface at all.
 * ============================================================
 */

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

function fileFilter(req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(new Error("Only JPEG, PNG, WEBP, or GIF images are allowed"));
  }
  return cb(null, true);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter,
});

/**
 * Single-file upload for the `photo` field, with a friendly 400 on
 * multer errors (wrong type, too large) instead of letting them fall
 * through to the generic error handler as a 500.
 */
export function uploadSinglePhoto(req, res, next) {
  upload.single("photo")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || "Image upload failed" });
    }
    return next();
  });
}

export default upload;

/**
 * Verification documents: JPEG / PNG / WEBP photos or a PDF, max 5MB.
 * Same memory-storage approach as the profile photo — the buffer goes
 * straight to Cloudinary and is never written to disk.
 */
const DOCUMENT_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter(req, file, cb) {
    if (!DOCUMENT_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error("Only JPEG, PNG, WEBP images or PDF files are allowed"));
    }
    return cb(null, true);
  },
});

/** Single-file upload for the `document` field, with a friendly 400 on failure. */
export function uploadSingleDocument(req, res, next) {
  documentUpload.single("document")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || "Document upload failed" });
    }
    return next();
  });
}

/**
 * Work-post media: up to five photos, or one short video. Files are checked by
 * type here. The video length is checked after upload, when Cloudinary reports it.
 */
const WORK_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const WORK_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
const WORK_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const WORK_MAX_VIDEO_BYTES = 40 * 1024 * 1024;

const workMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: WORK_MAX_VIDEO_BYTES, files: 5 },
  fileFilter(req, file, cb) {
    if (![...WORK_IMAGE_TYPES, ...WORK_VIDEO_TYPES].includes(file.mimetype)) {
      return cb(new Error("Only JPEG, PNG, WEBP photos or MP4, MOV, WEBM videos are allowed"));
    }
    return cb(null, true);
  },
});

/** Up to five files in the `media` field. Oversized photos are rejected in the controller. */
export function uploadWorkMedia(req, res, next) {
  workMediaUpload.array("media", 5)(req, res, (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "A file is too large (photos 8MB, videos 40MB)" : err.message;
      return res.status(400).json({ success: false, message: message || "Upload failed" });
    }
    return next();
  });
}

export const WORK_LIMITS = { WORK_MAX_IMAGE_BYTES, WORK_IMAGE_TYPES, WORK_VIDEO_TYPES };
