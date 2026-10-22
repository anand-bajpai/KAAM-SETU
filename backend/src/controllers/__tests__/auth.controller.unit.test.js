import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import User from "../../models/User.js";
import AuditLog from "../../models/AuditLog.js";
import RefreshToken from "../../models/RefreshToken.js";
import cloudinary from "../../config/cloudinary.js";
import { hashSecret, minutesFromNow } from "../../utils/tokens.js";
import {
  login,
  verifyEmail,
  updateProfile,
  uploadProfilePhoto,
  removeProfilePhoto,
} from "../auth.controller.js";

/**
 * ============================================================
 * PHASE 14F — auth.controller.js unit tests
 * ============================================================
 * Same "no live MongoDB/Redis in this sandbox" constraint as
 * booking.controller.unit.test.js — User model statics are mocked
 * with t.mock.method(...), and controllers are called directly with
 * hand-built req/res objects (no supertest / no running HTTP server).
 *
 * These exist to turn Part 4 (email verification), Part 5 (email +
 * phone login), and Part 22 (IDOR on self-service profile/photo)
 * from "verified by code review" into actual executable proof.
 * ============================================================
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-not-a-real-secret";

// logAuditAction() is called by every flow under test here (login,
// verifyEmail, updateProfile, ...) and deliberately swallows its own
// failures (see utils/auditLogger.js) so a logging problem can never
// break the request — but with no live MongoDB in this sandbox,
// AuditLog.create() would otherwise sit for a ~10s mongoose buffering
// timeout on every single call before failing. Mocking it to resolve
// instantly keeps the suite fast without weakening what's actually
// under test (none of these tests assert on audit-log content).
test.beforeEach((t) => {
  t.mock.method(AuditLog, "create", async (doc) => ({ _id: "audit1", createdAt: new Date(), ...doc }));
  // login/register now start a refresh-token session (a DB write) — mocked for the same reason.
  t.mock.method(RefreshToken, "create", async (doc) => doc);
});

function mockRes() {
  return {
    statusCode: null,
    body: null,
    cookies: {},
    cookie(name, value, options) {
      this.cookies[name] = { value, options };
      return this;
    },
    clearCookie(name) {
      delete this.cookies[name];
      return this;
    },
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

function mockNext() {
  const calls = [];
  const fn = (err) => calls.push(err);
  fn.calls = calls;
  return fn;
}

/** Chainable, awaitable stand-in for a Mongoose Query (mirrors booking.controller.unit.test.js). */
/**
 * Emulates User.updateOne for the in-memory fake user, following MongoDB's
 * semantics for the operators verifyEmail uses: equality and $lt in the
 * filter, $inc and $set in the update. Returns { modifiedCount } like the
 * driver so the controller's conditional-write branches are exercised.
 * Mirrors the real persistence path (verifyEmail now reserves attempts and
 * consumes the OTP through updateOne instead of save()).
 */
function emulateUpdateOne(t, user) {
  t.mock.method(User, "updateOne", async (filter, update) => {
    for (const [key, cond] of Object.entries(filter)) {
      if (key === "_id") {
        if (String(user._id) !== String(cond)) return { modifiedCount: 0 };
      } else if (cond && typeof cond === "object" && "$lt" in cond) {
        if (!(user[key] < cond.$lt)) return { modifiedCount: 0 };
      } else if (user[key] !== cond) {
        return { modifiedCount: 0 };
      }
    }
    for (const [field, delta] of Object.entries(update.$inc || {})) {
      user[field] = (user[field] || 0) + delta;
    }
    for (const [field, value] of Object.entries(update.$set || {})) {
      user[field] = value;
    }
    return { modifiedCount: 1 };
  });
}

function queryResolving(value) {
  return {
    select: () => queryResolving(value),
    sort: () => queryResolving(value),
    limit: () => queryResolving(value),
    populate: () => queryResolving(value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
}

function fakeUser(overrides = {}) {
  const saveCalls = [];
  return {
    _id: "user1",
    role: "user",
    isActive: true,
    isVerified: false,
    name: "Test Customer",
    email: "customer@example.com",
    phone: "",
    profileImage: "",
    otpAttempts: 0,
    // Password login needs a stored password; phone-only accounts have none.
    password: "stored-hash",
    ...overrides,
    save: async function (opts) {
      saveCalls.push(opts);
      return this;
    },
    _saveCalls: saveCalls,
  };
}

// ============================================================
// PART 4 — EMAIL VERIFICATION
// ============================================================

test("verifyEmail: valid OTP marks the user verified (single request)", async (t) => {
  const rawOtp = "123456";
  const user = fakeUser({
    isVerified: false,
    otpHash: hashSecret(rawOtp),
    otpExpires: minutesFromNow(10),
    otpPurpose: "email_verification",
    otpAttempts: 0,
  });

  t.mock.method(User, "findOne", () => queryResolving(user));
  emulateUpdateOne(t, user);

  const req = { body: { email: user.email, otp: rawOtp } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(user.isVerified, true);
  // Single-use: OTP fields cleared after success.
  assert.equal(user.otpHash, null);
  assert.equal(user.otpExpires, null);
});

test("verifyEmail: invalid OTP is rejected and does not verify the account", async (t) => {
  const user = fakeUser({
    isVerified: false,
    otpHash: hashSecret("123456"),
    otpExpires: minutesFromNow(10),
    otpPurpose: "email_verification",
    otpAttempts: 0,
  });

  t.mock.method(User, "findOne", () => queryResolving(user));
  emulateUpdateOne(t, user);

  const req = { body: { email: user.email, otp: "000000" } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(user.isVerified, false);
  assert.equal(user.otpAttempts, 1);
});

test("verifyEmail: expired OTP is rejected", async (t) => {
  const rawOtp = "123456";
  const user = fakeUser({
    isVerified: false,
    otpHash: hashSecret(rawOtp),
    otpExpires: new Date(Date.now() - 60 * 1000), // 1 minute in the past
    otpPurpose: "email_verification",
    otpAttempts: 0,
  });

  t.mock.method(User, "findOne", () => queryResolving(user));

  const req = { body: { email: user.email, otp: rawOtp } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.equal(user.isVerified, false);
});

test("verifyEmail: an already-used OTP cannot be replayed (otpHash cleared after success)", async (t) => {
  const rawOtp = "123456";
  // Simulates the state right after a successful verification.
  const user = fakeUser({
    isVerified: true,
    otpHash: null,
    otpExpires: null,
    otpPurpose: null,
    otpAttempts: 0,
  });

  t.mock.method(User, "findOne", () => queryResolving(user));

  const req = { body: { email: user.email, otp: rawOtp } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  // Already-verified short-circuit — still a 200, but explicitly
  // "already verified", not a fresh verification.
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, "Email already verified");
});

test("verifyEmail: already-verified account returns success without re-verifying", async (t) => {
  const user = fakeUser({ isVerified: true });
  t.mock.method(User, "findOne", () => queryResolving(user));

  const req = { body: { email: user.email, otp: "999999" } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, "Email already verified");
});

test("verifyEmail: no account for the email returns a generic invalid response (no enumeration)", async (t) => {
  t.mock.method(User, "findOne", () => queryResolving(null));

  const req = { body: { email: "nobody@example.com", otp: "123456" } };
  const res = mockRes();
  await verifyEmail(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /invalid or expired/i);
});

// ============================================================
// PART 5 — EMAIL + PHONE LOGIN (same auth system, one endpoint)
// ============================================================

test("login: email identifier logs in via User.findOne({ email })", async (t) => {
  const user = fakeUser({
    email: "customer@example.com",
    isVerified: true,
    comparePassword: async () => true,
  });

  let queriedWith = null;
  t.mock.method(User, "findOne", (query) => {
    queriedWith = query;
    return queryResolving(user);
  });

  const req = { body: { identifier: "customer@example.com", password: "Passw0rd!" }, ip: "127.0.0.1", headers: {} };
  const res = mockRes();
  await login(req, res, mockNext());

  assert.deepEqual(queriedWith, { email: "customer@example.com" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);

  // Session: access token in the body, refresh token ONLY in an httpOnly cookie.
  assert.ok(res.body.token);
  assert.equal(res.body.refreshToken, undefined);
  assert.ok(res.cookies.kaamsetu_rt.value);
  assert.equal(res.cookies.kaamsetu_rt.options.httpOnly, true);
  assert.equal(res.cookies.kaamsetu_rt.options.path, "/api/v1/auth");
});

test("login: phone identifier logs in via User.findOne({ phone }), normalized", async (t) => {
  const user = fakeUser({
    email: "customer@example.com",
    phone: "+919876543210",
    isVerified: true,
    comparePassword: async () => true,
  });

  let queriedWith = null;
  t.mock.method(User, "findOne", (query) => {
    queriedWith = query;
    return queryResolving(user);
  });

  // Same number, "loose" formatting — must still normalize and match.
  const req = { body: { identifier: "98765 43210", password: "Passw0rd!" }, ip: "127.0.0.1", headers: {} };
  const res = mockRes();
  await login(req, res, mockNext());

  assert.deepEqual(queriedWith, { phone: "+919876543210" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
});

test("login: unknown phone number returns a generic 401 (not 'invalid email')", async (t) => {
  t.mock.method(User, "findOne", () => queryResolving(null));

  const req = { body: { identifier: "9876543210", password: "whatever" }, ip: "127.0.0.1", headers: {} };
  const res = mockRes();
  await login(req, res, mockNext());

  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /phone/i);
});

test("login: wrong password on a phone-identified account is rejected", async (t) => {
  const user = fakeUser({
    phone: "+919876543210",
    isVerified: true,
    comparePassword: async () => false,
  });
  t.mock.method(User, "findOne", () => queryResolving(user));
  // A failed sign-in now increments the account's failure counter (Phase 3 lockout). The fake user is not
  // persisted, so the write is stubbed; the assertion below is unchanged.
  t.mock.method(User, "updateOne", async () => ({ modifiedCount: 1 }));

  const req = { body: { identifier: "9876543210", password: "wrong" }, ip: "127.0.0.1", headers: {} };
  const res = mockRes();
  await login(req, res, mockNext());

  assert.equal(res.statusCode, 401);
});

test("login: backward-compatible {email, password} shape (no identifier field) still works", async (t) => {
  const user = fakeUser({ email: "legacy@example.com", isVerified: true, comparePassword: async () => true });
  t.mock.method(User, "findOne", () => queryResolving(user));

  const req = { body: { email: "legacy@example.com", password: "Passw0rd!" }, ip: "127.0.0.1", headers: {} };
  const res = mockRes();
  await login(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
});

// ============================================================
// PART 8/9 — SELF-SERVICE PROFILE UPDATE
// ============================================================

test("updateProfile: updates only name/phone, never role/permissions from the body", async (t) => {
  const user = fakeUser({ role: "user", name: "Old Name", phone: "" });
  t.mock.method(User, "findById", () => queryResolving(user));
  t.mock.method(User, "findOne", () => queryResolving(null)); // no phone collision

  const req = {
    user: { _id: "user1" },
    body: { name: "New Name", phone: "9876543210", role: "admin", isVerified: true },
  };
  const res = mockRes();
  await updateProfile(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(user.name, "New Name");
  assert.equal(user.phone, "+919876543210");
  // Never touched, even though present in req.body.
  assert.equal(user.role, "user");
});

test("updateProfile: rejects a phone already used by a different user", async (t) => {
  const user = fakeUser({ _id: "user1", phone: "" });
  const otherUser = fakeUser({ _id: "user2", phone: "+919876543210" });

  t.mock.method(User, "findById", () => queryResolving(user));
  t.mock.method(User, "findOne", () => queryResolving(otherUser));

  const req = { user: { _id: "user1" }, body: { phone: "9876543210" } };
  const res = mockRes();
  await updateProfile(req, res, mockNext());

  assert.equal(res.statusCode, 409);
  assert.equal(user.phone, ""); // unchanged
});

// ============================================================
// PART 22 — IDOR: profile/photo endpoints only ever act on req.user
// ============================================================

test("updateProfile: ignores any id in the request body — only req.user._id is ever looked up", async (t) => {
  const userA = fakeUser({ _id: "userA", name: "A" });
  let lookedUpId = null;

  t.mock.method(User, "findById", (id) => {
    lookedUpId = id;
    return queryResolving(userA);
  });
  t.mock.method(User, "findOne", () => queryResolving(null));

  // Attacker tries to smuggle another user's id into the body.
  const req = { user: { _id: "userA" }, body: { name: "Hijacked", _id: "userB", userId: "userB" } };
  const res = mockRes();
  await updateProfile(req, res, mockNext());

  assert.equal(lookedUpId, "userA");
  assert.equal(res.statusCode, 200);
});

test("uploadProfilePhoto: without Cloudinary configured, returns 503 (never fakes success)", async (t) => {
  const originalCloud = process.env.CLOUDINARY_CLOUD_NAME;
  const originalKey = process.env.CLOUDINARY_API_KEY;
  const originalSecret = process.env.CLOUDINARY_API_SECRET;
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;

  try {
    const req = {
      user: { _id: "user1" },
      file: { buffer: Buffer.from("fake-image-bytes"), mimetype: "image/png" },
    };
    const res = mockRes();
    await uploadProfilePhoto(req, res, mockNext());

    assert.equal(res.statusCode, 503);
    assert.equal(res.body.success, false);
  } finally {
    if (originalCloud) process.env.CLOUDINARY_CLOUD_NAME = originalCloud;
    if (originalKey) process.env.CLOUDINARY_API_KEY = originalKey;
    if (originalSecret) process.env.CLOUDINARY_API_SECRET = originalSecret;
  }
});

test("uploadProfilePhoto: rejects when no file was attached", async (t) => {
  const req = { user: { _id: "user1" }, file: undefined };
  const res = mockRes();
  await uploadProfilePhoto(req, res, mockNext());

  assert.equal(res.statusCode, 400);
});

test("removeProfilePhoto: clears profileImage for the authenticated user only", async (t) => {
  const user = fakeUser({ _id: "user1", profileImage: "https://res.cloudinary.com/x/image/upload/old.jpg" });
  let lookedUpId = null;
  t.mock.method(User, "findById", (id) => {
    lookedUpId = id;
    return queryResolving(user);
  });

  const req = { user: { _id: "user1" } };
  const res = mockRes();
  await removeProfilePhoto(req, res, mockNext());

  assert.equal(lookedUpId, "user1");
  assert.equal(res.statusCode, 200);
  assert.equal(user.profileImage, "");
});

// ============================================================
// SESSIONS — refresh / logout endpoints
// ============================================================

import { refresh, logout } from "../auth.controller.js";

test("refresh: rejects a request without the X-Requested-With header (CSRF guard)", async (t) => {
  const find = t.mock.method(RefreshToken, "findOne", async () => null);
  const res = mockRes();
  await refresh({ headers: {}, cookies: { kaamsetu_rt: "raw" } }, res, mockNext());
  assert.equal(res.statusCode, 400);
  assert.equal(find.mock.callCount(), 0);
});

test("refresh: no cookie -> 401 and the dead cookie is cleared", async (t) => {
  t.mock.method(RefreshToken, "findOne", async () => null);
  const res = mockRes();
  res.cookies.kaamsetu_rt = { value: "stale" };
  await refresh({ headers: { "x-requested-with": "XMLHttpRequest" }, cookies: {} }, res, mockNext());
  assert.equal(res.statusCode, 401);
  assert.equal(res.cookies.kaamsetu_rt, undefined);
});

test("refresh: valid cookie returns a fresh access token + rotated cookie, no refresh token in body", async (t) => {
  const userId = "507f1f77bcf86cd799439011";
  const record = { _id: "r1", user: userId, family: "f", expiresAt: new Date(Date.now() + 1e6), revokedAt: null };
  t.mock.method(RefreshToken, "findOne", async () => record);
  t.mock.method(RefreshToken, "findOneAndUpdate", async () => record);
  const user = fakeUser({ isActive: true });
  user._id = { toString: () => userId };
  t.mock.method(User, "findById", async () => user);
  const res = mockRes();
  await refresh({ headers: { "x-requested-with": "XMLHttpRequest" }, cookies: { kaamsetu_rt: "raw" } }, res, mockNext());
  assert.equal(res.statusCode, 200);
  assert.ok(jwt.verify(res.body.token, process.env.JWT_SECRET).id === userId);
  assert.equal(res.body.refreshToken, undefined);
  assert.notEqual(res.cookies.kaamsetu_rt.value, "raw");
  assert.equal(res.cookies.kaamsetu_rt.options.httpOnly, true);
});

test("logout: is idempotent, revokes the session and clears the cookie", async (t) => {
  t.mock.method(RefreshToken, "findOne", async () => ({ family: "f" }));
  const upd = t.mock.method(RefreshToken, "updateMany", async () => ({}));
  const res = mockRes();
  res.cookies.kaamsetu_rt = { value: "raw" };
  await logout({ cookies: { kaamsetu_rt: "raw" } }, res, mockNext());
  assert.equal(res.statusCode, 200);
  assert.equal(upd.mock.callCount(), 1);
  assert.equal(res.cookies.kaamsetu_rt, undefined);

  const res2 = mockRes();
  await logout({ cookies: {} }, res2, mockNext());
  assert.equal(res2.statusCode, 200);
});
