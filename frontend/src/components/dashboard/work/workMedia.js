/**
 * Client-side checks for work-post media. The server enforces the same rules,
 * this only gives the worker an answer before the upload starts.
 */

export const WORK_MAX_PHOTOS = 5;
export const WORK_MAX_VIDEO_SECONDS = 60;
export const WORK_MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const WORK_MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const WORK_CAPTION_MAX = 500;

export const WORK_ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm";

export const isVideoFile = (file) => Boolean(file?.type?.startsWith("video/"));

/**
 * Returns the first problem with the chosen files, or null if they can be posted.
 * `videoSeconds` is the length of the video, when one was chosen.
 */
export function checkWorkMedia(files, { videoSeconds } = {}) {
  if (!files || files.length === 0) return "Add at least one photo or a video.";

  const videos = files.filter(isVideoFile);
  const photos = files.filter((f) => !isVideoFile(f));

  if (videos.length > 0 && files.length > 1) return "A video post holds one video and no photos.";
  if (photos.length > WORK_MAX_PHOTOS) return `A post can have up to ${WORK_MAX_PHOTOS} photos.`;
  if (photos.some((f) => f.size > WORK_MAX_PHOTO_BYTES)) return "Each photo must be 8MB or smaller.";
  if (videos.some((f) => f.size > WORK_MAX_VIDEO_BYTES)) return "A video must be 40MB or smaller.";
  if (videos.length > 0 && videoSeconds != null && videoSeconds > WORK_MAX_VIDEO_SECONDS) {
    return `Videos must be ${WORK_MAX_VIDEO_SECONDS} seconds or shorter.`;
  }
  return null;
}

/** Length of a video file in seconds, read from its metadata in the browser. */
export function readVideoSeconds(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(video.duration) ? video.duration : null);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });
}
