import test from "node:test";
import assert from "node:assert/strict";
import User from "../../models/User.js";
import Booking from "../../models/Booking.js";
import WorkPost from "../../models/WorkPost.js";
import cloudinary from "../../config/cloudinary.js";
import {
  createWorkPost,
  rejectWorkPost,
  approveWorkPost,
  listWorkerWorkPosts,
} from "../workPost.controller.js";

/**
 * Work posts: controller checks with the database and Cloudinary mocked.
 */

const OBJ = (n) => `65f00000000000000000000${n}`;
const savedEnv = { ...process.env };

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const photo = (name = "a.jpg") => ({ originalname: name, mimetype: "image/jpeg", size: 1000, buffer: Buffer.from("x") });
const video = (name = "v.mp4") => ({ originalname: name, mimetype: "video/mp4", size: 5000, buffer: Buffer.from("v") });

function withCloudinary(t) {
  process.env.CLOUDINARY_CLOUD_NAME = "test";
  process.env.CLOUDINARY_API_KEY = "key";
  process.env.CLOUDINARY_API_SECRET = "secret";
  t.after(() => {
    process.env = { ...savedEnv };
  });
}

/** Each upload_stream call returns the next queued result. */
function mockUploads(t, results) {
  const queue = [...results];
  const destroyed = [];
  t.mock.method(cloudinary.uploader, "upload_stream", (options, cb) => ({
    end() {
      const next = queue.shift();
      cb(null, next);
    },
  }));
  t.mock.method(cloudinary.uploader, "destroy", async (publicId, opts) => {
    destroyed.push({ publicId, resource_type: opts?.resource_type });
    return { result: "ok" };
  });
  return { destroyed };
}

function mockWorker(t, worker) {
  t.mock.method(User, "findOne", () => ({ select: () => ({ lean: async () => worker }) }));
}

function mockBooking(t, booking) {
  t.mock.method(Booking, "findOne", () => ({ select: () => ({ lean: async () => booking }) }));
}

const approvedWorker = {
  _id: OBJ(1),
  role: "worker",
  workerProfile: { verificationStatus: "approved", categories: ["electrician"], city: "SITAPUR" },
};
const completedJob = { _id: OBJ(2), status: "completed", category: "electrician", city: "SITAPUR" };

function req(overrides = {}) {
  return {
    user: { _id: OBJ(1), role: "worker" },
    body: { bookingId: OBJ(2), category: "electrician", caption: "Fixed the wiring" },
    files: [photo()],
    ...overrides,
  };
}

const run = (r, res) => createWorkPost(r, res, (err) => { throw err; });

test("a post needs a completed job of the worker", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  mockBooking(t, { ...completedJob, status: "accepted" });
  mockUploads(t, []);
  const res = mockRes();
  await run(req(), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /completed/);
});

test("a worker can only post in a category they offer", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  const res = mockRes();
  await run(req({ body: { bookingId: OBJ(2), category: "plumber" } }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /category you offer/);
});

test("a job that already has a post is refused with 409", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  mockBooking(t, completedJob);
  t.mock.method(WorkPost, "findOne", () => ({ select: () => ({ lean: async () => ({ _id: OBJ(9) }) }) }));
  const res = mockRes();
  await run(req(), res);
  assert.equal(res.statusCode, 409);
});

test("a video cannot be mixed with photos", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  mockBooking(t, completedJob);
  t.mock.method(WorkPost, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  const res = mockRes();
  await run(req({ files: [video(), photo()] }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /one video/);
});

test("a video longer than 60 seconds is refused and its upload is removed", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  mockBooking(t, completedJob);
  t.mock.method(WorkPost, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  const { destroyed } = mockUploads(t, [{ public_id: "kaamsetu/work/x/long", secure_url: "https://c/long", resource_type: "video", duration: 95 }]);
  const createMock = t.mock.method(WorkPost, "create", async () => ({}));
  const res = mockRes();
  await run(req({ files: [video("long.mp4")] }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /60 seconds/);
  assert.equal(createMock.mock.callCount(), 0);
  assert.deepEqual(destroyed, [{ publicId: "kaamsetu/work/x/long", resource_type: "video" }]);
});

test("a valid post is saved pending, for the job's city, with its media", async (t) => {
  withCloudinary(t);
  mockWorker(t, approvedWorker);
  mockBooking(t, completedJob);
  t.mock.method(WorkPost, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  mockUploads(t, [
    { public_id: "kaamsetu/work/x/p1", secure_url: "https://c/p1.jpg", resource_type: "image", width: 800, height: 600, format: "jpg" },
    { public_id: "kaamsetu/work/x/p2", secure_url: "https://c/p2.jpg", resource_type: "image", width: 800, height: 600, format: "jpg" },
  ]);
  let stored = null;
  t.mock.method(WorkPost, "create", async (doc) => {
    stored = doc;
    return { _id: OBJ(7), ...doc, createdAt: new Date() };
  });
  const res = mockRes();
  await run(req({ files: [photo("1.jpg"), photo("2.jpg")] }), res);
  assert.equal(res.statusCode, 201);
  assert.equal(stored.status, "pending");
  assert.equal(stored.city, "SITAPUR");
  assert.equal(stored.media.length, 2);
  assert.equal(stored.media[0].kind, "image");
  // The response is the public shape: no booking id, no worker id.
  assert.equal("booking" in res.body.post, false);
  assert.equal("worker" in res.body.post, false);
});

test("the public list shows only approved posts of an approved worker, and 404s for anyone else", async (t) => {
  t.mock.method(User, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  const res = mockRes();
  await listWorkerWorkPosts({ params: { workerId: OBJ(1) } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 404);
});

test("rejecting a post needs a reason", async (t) => {
  t.mock.method(WorkPost, "findById", async () => ({ status: "pending", city: "SITAPUR" }));
  const res = mockRes();
  await rejectWorkPost({ params: { id: OBJ(7) }, body: { reason: " " }, user: { _id: OBJ(3), role: "admin", adminProfile: { managedCities: ["SITAPUR"] } } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 400);
});

test("an admin cannot approve a post from a city they do not manage", async (t) => {
  t.mock.method(WorkPost, "findById", async () => ({ status: "pending", city: "DELHI", save: async () => {} }));
  const res = mockRes();
  await approveWorkPost({ params: { id: OBJ(7) }, user: { _id: OBJ(3), role: "admin", adminProfile: { managedCities: ["SITAPUR"] } } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 403);
});

test("an admin approves a pending post in their city", async (t) => {
  const post = { status: "pending", city: "SITAPUR", rejectionReason: "", save: async () => {} };
  t.mock.method(WorkPost, "findById", async () => post);
  const res = mockRes();
  await approveWorkPost({ params: { id: OBJ(7) }, user: { _id: OBJ(3), role: "admin", adminProfile: { managedCities: ["SITAPUR"] } } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 200);
  assert.equal(post.status, "approved");
  assert.ok(post.reviewedAt instanceof Date);
});
