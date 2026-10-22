import test from "node:test";
import assert from "node:assert/strict";
import User from "../../models/User.js";
import WorkerDocument from "../../models/WorkerDocument.js";
import AuditLog from "../../models/AuditLog.js";
import cloudinary from "../../config/cloudinary.js";
import { listMyDocuments, uploadMyDocument, listWorkerDocuments } from "../worker.controller.js";

/**
 * Worker verification documents — controller-level checks. No live MongoDB
 * or Cloudinary here: model statics and the uploader are mocked, and the
 * handlers are called with hand-built req/res objects.
 */

function mockRes() {
  const res = {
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
  return res;
}

const workerReq = (extra = {}) => ({
  user: { _id: "65f000000000000000000001", role: "worker" },
  body: {},
  ...extra,
});

const savedEnv = { ...process.env };
function withCloudinaryEnv(t, on) {
  if (on) {
    process.env.CLOUDINARY_CLOUD_NAME = "test";
    process.env.CLOUDINARY_API_KEY = "key";
    process.env.CLOUDINARY_API_SECRET = "secret";
  } else {
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
  }
  t.after(() => {
    process.env = { ...savedEnv };
  });
}

test("uploadMyDocument rejects an unknown document type before touching storage", async (t) => {
  withCloudinaryEnv(t, true);
  const res = mockRes();
  const req = workerReq({ body: { docType: "passport" }, file: { buffer: Buffer.from("x"), mimetype: "application/pdf" } });

  await uploadMyDocument(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Unknown document type/);
});

test("uploadMyDocument returns 400 when no file is attached", async (t) => {
  withCloudinaryEnv(t, true);
  const res = mockRes();

  await uploadMyDocument(workerReq({ body: { docType: "aadhaar" } }), res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /No document file/);
});

test("uploadMyDocument returns 503 when Cloudinary is not configured", async (t) => {
  withCloudinaryEnv(t, false);
  const res = mockRes();
  const req = workerReq({ body: { docType: "aadhaar" }, file: { buffer: Buffer.from("x"), mimetype: "image/png" } });

  await uploadMyDocument(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 503);
});

test("uploadMyDocument stores a PRIVATE asset and saves only the public id", async (t) => {
  withCloudinaryEnv(t, true);
  let uploadOptions = null;
  t.mock.method(cloudinary.uploader, "upload_stream", (options, cb) => {
    uploadOptions = options;
    return {
      end() {
        cb(null, { public_id: "kaamsetu/worker-documents/w1/aadhaar", resource_type: "image" });
      },
    };
  });
  t.mock.method(User, "findOne", () => ({
    select: () => ({ lean: async () => ({ _id: "65f000000000000000000001" }) }),
  }));
  t.mock.method(AuditLog, "create", async () => ({}));
  let saved = null;
  t.mock.method(WorkerDocument, "findOneAndUpdate", async (filter, update) => {
    saved = { filter, update };
    return { docType: "aadhaar", mimeType: "image/png", uploadedAt: new Date("2026-10-22T10:00:00Z") };
  });

  const res = mockRes();
  const req = workerReq({
    body: { docType: "aadhaar" },
    file: { buffer: Buffer.from("x"), mimetype: "image/png" },
  });

  await uploadMyDocument(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(uploadOptions.type, "private", "documents must not be reachable by a plain URL");
  assert.equal(uploadOptions.public_id, "aadhaar");
  assert.equal(saved.filter.docType, "aadhaar");
  assert.equal(saved.update.$set.publicId, "kaamsetu/worker-documents/w1/aadhaar");
  // The response must not leak the storage id or any URL.
  assert.equal("publicId" in res.body.document, false);
  assert.equal("url" in res.body.document, false);
});

test("listMyDocuments never returns storage ids", async (t) => {
  t.mock.method(WorkerDocument, "find", () => ({
    select: () => ({
      lean: async () => [
        { docType: "pan", mimeType: "application/pdf", uploadedAt: new Date(), publicId: "secret/path" },
      ],
    }),
  }));

  const res = mockRes();
  await listMyDocuments(workerReq(), res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.documents.length, 1);
  assert.equal("publicId" in res.body.documents[0], false);
  assert.equal(res.body.documents[0].docType, "pan");
});

test("listWorkerDocuments blocks an admin outside the worker's managed city", async (t) => {
  withCloudinaryEnv(t, true);
  t.mock.method(User, "findOne", () => ({
    select: () => ({ lean: async () => ({ _id: "65f000000000000000000001", workerProfile: { city: "DELHI" } }) }),
  }));
  const res = mockRes();
  const req = {
    user: { _id: "65f0000000000000000000aa", role: "admin", adminProfile: { managedCities: ["SITAPUR"] } },
    params: { id: "65f000000000000000000001" },
  };

  await listWorkerDocuments(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 403);
});

test("listWorkerDocuments returns a signed, expiring link for an in-scope admin", async (t) => {
  withCloudinaryEnv(t, true);
  t.mock.method(User, "findOne", () => ({
    select: () => ({ lean: async () => ({ _id: "65f000000000000000000001", workerProfile: { city: "SITAPUR" } }) }),
  }));
  t.mock.method(WorkerDocument, "find", () => ({
    sort: () => ({
      lean: async () => [
        {
          docType: "aadhaar",
          publicId: "kaamsetu/worker-documents/w1/aadhaar",
          resourceType: "image",
          format: "png",
          mimeType: "image/png",
          uploadedAt: new Date(),
        },
      ],
    }),
  }));
  let signedWith = null;
  t.mock.method(cloudinary.utils, "private_download_url", (publicId, format, options) => {
    signedWith = { publicId, format, options };
    return "https://res.cloudinary.test/signed-link";
  });

  const res = mockRes();
  const req = {
    user: { _id: "65f0000000000000000000aa", role: "admin", adminProfile: { managedCities: ["SITAPUR"] } },
    params: { id: "65f000000000000000000001" },
  };

  await listWorkerDocuments(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.documents[0].downloadUrl, "https://res.cloudinary.test/signed-link");
  assert.equal(signedWith.options.type, "private");
  assert.ok(signedWith.options.expires_at > Math.floor(Date.now() / 1000));
  assert.equal("publicId" in res.body.documents[0], false);
});
