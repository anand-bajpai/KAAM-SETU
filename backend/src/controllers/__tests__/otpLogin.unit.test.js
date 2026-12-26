import test from "node:test";
import assert from "node:assert/strict";
import User from "../../models/User.js";
import OtpChallenge from "../../models/OtpChallenge.js";
import RefreshToken from "../../models/RefreshToken.js";
import AuditLog from "../../models/AuditLog.js";
import { hashSecret } from "../../utils/tokens.js";
import { requestPhoneOtp, verifyLoginOtp, login } from "../auth.controller.js";

/**
 * Customer OTP login — controller-level checks. No live MongoDB or SMS
 * provider here: model statics are mocked with t.mock.method(...) and the
 * handlers are called directly. SMS_PROVIDER is unset in the test environment,
 * so sending a code fails the way it does in production until a provider
 * is configured.
 */

delete process.env.SMS_PROVIDER;
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-otp-login";

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    cookies: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    cookie(name, value) {
      this.cookies[name] = value;
      return this;
    },
  };
}

const noop = () => {};

function stubAuditLog(t) {
  t.mock.method(AuditLog, "create", async () => ({}));
}

/** A challenge document as Mongoose would return it, with a code hash the test controls. */
function challengeDoc({ id = "65f0000000000000000000c1", code = "123456", kind = "phone", target = "+919789747833", attempts = 0, expiresInMs = 5 * 60 * 1000 } = {}) {
  return {
    _id: id,
    kind,
    target,
    attempts,
    codeHash: hashSecret(`${id}:${code}`),
    lastSentAt: new Date(Date.now() - 60 * 1000),
    expiresAt: new Date(Date.now() + expiresInMs),
    googleId: undefined,
    googleName: "",
    save: async () => {},
  };
}

test("requestPhoneOtp: rejects a number that is not a valid Indian mobile, before touching the database", async (t) => {
  let queried = false;
  t.mock.method(OtpChallenge, "findOne", () => {
    queried = true;
    return {};
  });
  const res = mockRes();
  await requestPhoneOtp({ body: { phone: "12345" } }, res, noop);
  assert.equal(res.statusCode, 400);
  assert.equal(queried, false);
});

test("requestPhoneOtp: when no SMS provider is configured, nothing is stored and the app gets a clear 503", async (t) => {
  stubAuditLog(t);
  t.mock.method(OtpChallenge, "findOne", () => ({
    sort: () => ({ select: () => ({ lean: async () => null }) }),
  }));
  let saved = false;
  t.mock.method(OtpChallenge.prototype, "save", async () => {
    saved = true;
  });

  const res = mockRes();
  await requestPhoneOtp({ body: { phone: "9789747833" } }, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /can't send login codes/);
  assert.equal(saved, false, "a code that was never delivered must not be stored");
});

test("requestPhoneOtp: a second request inside the cooldown is refused with 429", async (t) => {
  t.mock.method(OtpChallenge, "findOne", () => ({
    sort: () => ({
      select: () => ({ lean: async () => ({ lastSentAt: new Date(Date.now() - 5 * 1000) }) }),
    }),
  }));
  const res = mockRes();
  await requestPhoneOtp({ body: { phone: "9789747833" } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 429);
  assert.ok(res.body.retryAfterSeconds > 0);
});

test("verifyLoginOtp: a wrong code is counted and the response says how many tries are left", async (t) => {
  stubAuditLog(t);
  const challenge = challengeDoc();
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  let incremented = false;
  t.mock.method(OtpChallenge, "findOneAndUpdate", async (filter, update) => {
    assert.equal(filter.codeHash, challenge.codeHash);
    assert.equal(filter.attempts.$lt, 5);
    incremented = update.$inc?.attempts === 1;
    return { attempts: 1 };
  });

  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "000000" } }, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /4 attempts left/);
  assert.equal(incremented, true);
});

test("verifyLoginOtp: after five wrong codes the challenge is locked out with 429", async (t) => {
  stubAuditLog(t);
  const challenge = challengeDoc({ attempts: 5 });
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 429);
});

test("verifyLoginOtp: an expired code is refused even if it is correct", async (t) => {
  stubAuditLog(t);
  const challenge = challengeDoc({ expiresInMs: -1000 });
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /expired/);
});

test("verifyLoginOtp: a code that was already used (challenge deleted) cannot sign in twice", async (t) => {
  stubAuditLog(t);
  const challenge = challengeDoc();
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  t.mock.method(OtpChallenge, "findOneAndDelete", async () => null); // another request won the race
  let userQueried = false;
  t.mock.method(User, "findOne", () => {
    userQueried = true;
    return null;
  });
  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 400);
  assert.equal(userQueried, false);
});

test("verifyLoginOtp: a staff phone number is refused — staff sign in with a password only", async (t) => {
  stubAuditLog(t);
  const challenge = challengeDoc();
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  t.mock.method(OtpChallenge, "findOneAndDelete", async () => challenge);
  t.mock.method(User, "findOne", async () => ({ _id: "admin1", role: "admin", isActive: true }));
  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /email and password/);
});

test("verifyLoginOtp: a new phone number creates a phone-only customer with no password, name or email", async (t) => {
  stubAuditLog(t);
  t.mock.method(RefreshToken, "create", async () => ({}));
  const challenge = challengeDoc();
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  t.mock.method(OtpChallenge, "findOneAndDelete", async () => challenge);
  t.mock.method(User, "findOne", async () => null);
  let createdWith = null;
  t.mock.method(User, "create", async (doc) => {
    createdWith = doc;
    return {
      _id: "65f0000000000000000000u1",
      role: "user",
      phone: doc.phone,
      authProvider: doc.authProvider,
      toObject() {
        return { ...doc, _id: "65f0000000000000000000u1" };
      },
    };
  });

  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 201);
  assert.equal(createdWith.phone, "+919789747833");
  assert.equal(createdWith.role, "user");
  assert.equal(createdWith.authProvider, "phone");
  assert.equal("password" in createdWith, false);
  assert.equal("name" in createdWith, false);
  assert.equal("email" in createdWith, false);
  assert.equal(res.body.isNewAccount, true);
  assert.ok(res.body.token);
});

test("login (password): a phone-only account with no password is told to use the one-time code", async (t) => {
  stubAuditLog(t);
  t.mock.method(User, "findOne", () => ({
    select: async () => ({ _id: "u1", role: "user", isActive: true, phone: "+919789747833", password: undefined }),
  }));
  const res = mockRes();
  await login({ body: { identifier: "9789747833", password: "anything" }, ip: "127.0.0.1", headers: {} }, res, (err) => {
    throw err;
  });
  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /one-time code/);
});

test("verifyLoginOtp (Gmail): a correct code signs in the existing Google account and links its Google id", async (t) => {
  stubAuditLog(t);
  t.mock.method(RefreshToken, "create", async () => ({}));
  const challenge = challengeDoc({ kind: "google", target: "ravi@gmail.com" });
  challenge.googleId = "google-sub-123";
  challenge.googleName = "Ravi Kumar";
  t.mock.method(OtpChallenge, "findById", () => ({ select: async () => challenge }));
  t.mock.method(OtpChallenge, "findOneAndDelete", async () => challenge);

  // An unverified account being linked to Google also revokes its old sessions.
  t.mock.method(RefreshToken, "updateMany", async () => ({}));

  const saved = { calls: 0 };
  const existing = {
    _id: "65f000000000000000000009",
    role: "user",
    isActive: true,
    isVerified: false,
    email: "ravi@gmail.com",
    name: "Ravi Kumar",
    authProvider: "local",
    googleId: undefined,
    password: "stored-hash",
    save: async () => {
      saved.calls += 1;
    },
    toObject() {
      return { _id: this._id, role: this.role, email: this.email, name: this.name, isVerified: this.isVerified };
    },
  };
  t.mock.method(User, "findOne", async (query) => {
    // Lookup by Google id finds nothing; the lookup by email finds the account.
    return query.googleId ? null : existing;
  });

  const res = mockRes();
  await verifyLoginOtp({ body: { challengeId: challenge._id, code: "123456" } }, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(existing.googleId, "google-sub-123", "the Google id is linked to the account");
  assert.equal(existing.isVerified, true, "Google has confirmed the email");
  assert.ok(saved.calls >= 1);
  assert.equal(res.body.isNewAccount, false);
});
