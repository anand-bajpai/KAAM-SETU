import mongoose from "mongoose";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import WorkPost, { WORK_POST_MAX_PHOTOS, WORK_POST_MAX_VIDEO_SECONDS } from "../models/WorkPost.js";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";
import { canManageCity, applyCityScope } from "../utils/scope.js";
import { WORK_LIMITS } from "../middleware/upload.js";
import logger from "../utils/logger.js";

/**
 * Work posts: a worker shows a finished job with photos or a short video.
 *
 *   POST   /work-posts                 worker   create (pending review)
 *   GET    /work-posts/mine            worker   own posts, all statuses
 *   DELETE /work-posts/:id             worker   delete own post and its media
 *   GET    /work-posts/worker/:workerId public  approved posts of an approved worker
 *   GET    /work-posts/feed            public  newest approved posts across workers (cursor paged)
 *   GET    /work-posts/pending         admin    review queue (city-scoped)
 *   PATCH  /work-posts/:id/approve     admin    publish (city-scoped)
 *   PATCH  /work-posts/:id/reject      admin    reject with a reason (city-scoped)
 */

class MediaError extends Error {}

const isVideo = (file) => file.mimetype.startsWith("video/");

/** Only the fields a viewer needs. Never the booking's customer, address or review data. */
function toPublicPost(post) {
  return {
    _id: post._id,
    category: post.category,
    caption: post.caption || "",
    status: post.status,
    rejectionReason: post.rejectionReason || "",
    createdAt: post.createdAt,
    media: (post.media || []).map((m) => ({
      kind: m.kind,
      url: m.url,
      width: m.width,
      height: m.height,
      duration: m.duration,
    })),
  };
}

function uploadToCloudinary(file, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error) return reject(error);
      return resolve(result);
    });
    stream.end(file.buffer);
  });
}

/** Removes uploaded assets when a post is not saved. Failures are logged, not thrown. */
async function destroyAssets(media) {
  await Promise.all(
    media.map((m) =>
      cloudinary.uploader.destroy(m.publicId, { resource_type: m.kind }).catch((error) => {
        logger.error("Work post media cleanup failed", { publicId: m.publicId, error: error.message });
      })
    )
  );
}

/** POST /work-posts  multipart: bookingId, category, caption?, media (1 to 5 files) */
export async function createWorkPost(req, res, next) {
  try {
    const bookingId = String(req.body.bookingId || "");
    const category = String(req.body.category || "").trim();
    const caption = String(req.body.caption || "").trim();
    const files = req.files || [];

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: "Choose the completed job this post is about" });
    }
    if (!category) {
      return res.status(400).json({ success: false, message: "Category is required" });
    }
    if (caption.length > 500) {
      return res.status(400).json({ success: false, message: "Caption must be 500 characters or fewer" });
    }
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: "Add at least one photo or a video" });
    }
    const videos = files.filter(isVideo);
    if (videos.length > 0 && files.length > 1) {
      return res.status(400).json({ success: false, message: "A video post holds one video and no photos" });
    }
    if (files.length > WORK_POST_MAX_PHOTOS) {
      return res.status(400).json({ success: false, message: `A post can have up to ${WORK_POST_MAX_PHOTOS} photos` });
    }
    const oversizePhoto = files.find((f) => !isVideo(f) && f.size > WORK_LIMITS.WORK_MAX_IMAGE_BYTES);
    if (oversizePhoto) {
      return res.status(400).json({ success: false, message: "Each photo must be 8MB or smaller" });
    }
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({ success: false, message: "Uploads are not available right now." });
    }

    const worker = await User.findOne({ _id: req.user._id, role: "worker" }).select("workerProfile").lean();
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }
    if (worker.workerProfile?.verificationStatus !== "approved") {
      return res.status(403).json({ success: false, message: "Only approved workers can post work" });
    }
    if (!(worker.workerProfile?.categories || []).includes(category)) {
      return res.status(400).json({ success: false, message: "You can only post work in a category you offer" });
    }

    const booking = await Booking.findOne({ _id: bookingId, worker: req.user._id }).select("status category city").lean();
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }
    if (booking.status !== "completed") {
      return res.status(400).json({ success: false, message: "Only completed jobs can be posted" });
    }
    if (booking.category !== category) {
      return res.status(400).json({ success: false, message: "The post category must match the job" });
    }
    const alreadyPosted = await WorkPost.findOne({ booking: bookingId }).select("_id").lean();
    if (alreadyPosted) {
      return res.status(409).json({ success: false, message: "This job already has a post" });
    }

    const folder = `kaamsetu/work/${req.user._id}`;
    const uploaded = [];
    try {
      for (const file of files) {
        const kind = isVideo(file) ? "video" : "image";
        const result = await uploadToCloudinary(file, {
          folder,
          resource_type: kind,
          type: "upload",
        });
        const item = {
          kind,
          publicId: result.public_id,
          url: result.secure_url,
          width: result.width,
          height: result.height,
          duration: result.duration,
          format: result.format || "",
        };
        uploaded.push(item);
        if (kind === "video" && Number(result.duration) > WORK_POST_MAX_VIDEO_SECONDS) {
          throw new MediaError(`Videos must be ${WORK_POST_MAX_VIDEO_SECONDS} seconds or shorter`);
        }
      }
    } catch (error) {
      await destroyAssets(uploaded);
      if (error instanceof MediaError) {
        return res.status(400).json({ success: false, message: error.message });
      }
      throw error;
    }

    let post;
    try {
      post = await WorkPost.create({
        worker: req.user._id,
        booking: bookingId,
        category,
        city: booking.city,
        caption,
        media: uploaded,
        status: "pending",
      });
    } catch (error) {
      await destroyAssets(uploaded);
      if (error?.code === 11000) {
        return res.status(409).json({ success: false, message: "This job already has a post" });
      }
      throw error;
    }

    return res.status(201).json({ success: true, message: "Post sent for review", post: toPublicPost(post) });
  } catch (error) {
    return next(error);
  }
}

/** GET /work-posts/mine */
export async function listMyWorkPosts(req, res, next) {
  try {
    const posts = await WorkPost.find({ worker: req.user._id }).sort({ createdAt: -1 }).lean();
    // The worker's own list also carries the job id, so the app can avoid double-posting a job.
    return res.status(200).json({
      success: true,
      posts: posts.map((post) => ({ ...toPublicPost(post), bookingId: post.booking })),
    });
  } catch (error) {
    return next(error);
  }
}

/** DELETE /work-posts/:id — the worker's own post. Its media is removed from storage too. */
export async function deleteMyWorkPost(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid post id" });
    }
    const post = await WorkPost.findOne({ _id: id, worker: req.user._id });
    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found" });
    }
    await destroyAssets(post.media || []);
    await post.deleteOne();
    return res.status(200).json({ success: true, message: "Post deleted" });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /work-posts/worker/:workerId — public, no login. Shows approved posts of a
 * worker who is approved and active. Anything else is a 404, so unapproved
 * workers cannot be probed.
 */
export async function listWorkerWorkPosts(req, res, next) {
  try {
    const { workerId } = req.params;
    if (!mongoose.isValidObjectId(workerId)) {
      return res.status(400).json({ success: false, message: "Invalid worker id" });
    }
    const worker = await User.findOne({
      _id: workerId,
      role: "worker",
      isActive: true,
      "workerProfile.verificationStatus": "approved",
    })
      .select("name workerProfile.city workerProfile.categories workerProfile.rating workerProfile.completedJobs")
      .lean();
    if (!worker) {
      return res.status(404).json({ success: false, message: "Worker not found" });
    }

    const posts = await WorkPost.find({ worker: workerId, status: "approved" })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();

    return res.status(200).json({
      success: true,
      worker: {
        _id: worker._id,
        name: worker.name,
        city: worker.workerProfile?.city || "",
        categories: worker.workerProfile?.categories || [],
        rating: worker.workerProfile?.rating ?? 0,
        completedJobs: worker.workerProfile?.completedJobs ?? 0,
      },
      posts: posts.map(toPublicPost),
    });
  } catch (error) {
    return next(error);
  }
}

const FEED_PAGE_SIZE = 10;
const FEED_MAX_PAGE_SIZE = 20;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * GET /work-posts/feed?city=&before=&limit=  — public, no login.
 *
 * The customer's "work" feed: newest approved posts from workers who are still
 * approved and active. A worker who is suspended or unapproved drops out of the
 * feed at once, even if their posts are approved. `city` filters case-insensitively.
 * Paging is by cursor: send the `nextCursor` of one page as `before` for the next.
 */
export async function listWorkPostFeed(req, res, next) {
  try {
    const parsedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Math.min(FEED_MAX_PAGE_SIZE, Math.max(1, Number.isNaN(parsedLimit) ? FEED_PAGE_SIZE : parsedLimit));
    const city = String(req.query.city || "").trim().slice(0, 80);
    const before = req.query.before ? new Date(String(req.query.before)) : null;

    const filter = { status: "approved" };
    if (city) filter.city = new RegExp(`^${escapeRegex(city)}$`, "i");
    if (before && !Number.isNaN(before.getTime())) filter.createdAt = { $lt: before };

    // One extra row tells us whether another page exists without a count query.
    const rows = await WorkPost.find(filter).sort({ createdAt: -1 }).limit(limit + 1).lean();
    const page = rows.slice(0, limit);

    const workers = await User.find({
      _id: { $in: [...new Set(page.map((post) => String(post.worker)))] },
      role: "worker",
      isActive: true,
      "workerProfile.verificationStatus": "approved",
    })
      .select("name workerProfile.city workerProfile.categories workerProfile.rating workerProfile.completedJobs")
      .lean();
    const workerById = new Map(workers.map((worker) => [String(worker._id), worker]));

    const posts = page.flatMap((post) => {
      const worker = workerById.get(String(post.worker));
      if (!worker) return [];
      return [
        {
          ...toPublicPost(post),
          city: post.city,
          worker: {
            _id: worker._id,
            name: worker.name,
            city: worker.workerProfile?.city || "",
            categories: worker.workerProfile?.categories || [],
            rating: worker.workerProfile?.rating ?? 0,
            completedJobs: worker.workerProfile?.completedJobs ?? 0,
          },
        },
      ];
    });

    return res.status(200).json({
      success: true,
      posts,
      nextCursor: rows.length > limit ? page[page.length - 1].createdAt.toISOString() : null,
    });
  } catch (error) {
    return next(error);
  }
}

/** GET /work-posts/pending — admins see the queue for their managed cities; super_admin sees all. */
export async function listPendingWorkPosts(req, res, next) {
  try {
    const filter = applyCityScope(req.user, "city", { status: "pending" });
    const posts = await WorkPost.find(filter)
      .sort({ createdAt: 1 })
      .populate("worker", "name workerProfile.city")
      .lean();
    return res.status(200).json({
      success: true,
      posts: posts.map((post) => ({
        ...toPublicPost(post),
        city: post.city,
        worker: post.worker ? { _id: post.worker._id, name: post.worker.name } : null,
      })),
    });
  } catch (error) {
    return next(error);
  }
}

async function loadPendingPostForAdmin(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ success: false, message: "Invalid post id" });
    return null;
  }
  const post = await WorkPost.findById(id);
  if (!post) {
    res.status(404).json({ success: false, message: "Post not found" });
    return null;
  }
  if (!canManageCity(req.user, post.city)) {
    res.status(403).json({ success: false, message: "This post is outside your managed cities" });
    return null;
  }
  if (post.status !== "pending") {
    res.status(400).json({ success: false, message: `This post is already ${post.status}` });
    return null;
  }
  return post;
}

/** PATCH /work-posts/:id/approve */
export async function approveWorkPost(req, res, next) {
  try {
    const post = await loadPendingPostForAdmin(req, res);
    if (!post) return undefined;
    post.status = "approved";
    post.reviewedBy = req.user._id;
    post.reviewedAt = new Date();
    post.rejectionReason = "";
    await post.save();
    return res.status(200).json({ success: true, message: "Post approved", post: toPublicPost(post) });
  } catch (error) {
    return next(error);
  }
}

/** PATCH /work-posts/:id/reject  body: { reason } */
export async function rejectWorkPost(req, res, next) {
  try {
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 3) {
      return res.status(400).json({ success: false, message: "Give a short reason so the worker knows what to fix" });
    }
    if (reason.length > 300) {
      return res.status(400).json({ success: false, message: "Reason must be 300 characters or fewer" });
    }
    const post = await loadPendingPostForAdmin(req, res);
    if (!post) return undefined;
    post.status = "rejected";
    post.reviewedBy = req.user._id;
    post.reviewedAt = new Date();
    post.rejectionReason = reason;
    await post.save();
    return res.status(200).json({ success: true, message: "Post rejected", post: toPublicPost(post) });
  } catch (error) {
    return next(error);
  }
}
