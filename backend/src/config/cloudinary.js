import { v2 as cloudinary } from "cloudinary";

/**
 * Cloudinary is configured but not wired to any route yet.
 * Once worker profile photos / documents uploads are implemented,
 * import `cloudinary` from this module inside the relevant controller.
 */
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export default cloudinary;
