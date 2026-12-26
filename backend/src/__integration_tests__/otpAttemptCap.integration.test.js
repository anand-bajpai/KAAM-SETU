import "./support/isolateFromRedis.js";
import test, { before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestDatabase } from "./support/testDatabase.js";
import User from "../models/User.js";
import OtpChallenge from "../models/OtpChallenge.js";
import { verifyEmail, requestPhoneOtp, resendLoginOtp, verifyLoginOtp } from "../controllers/auth.controller.js";
import { hashSecret } from "../utils/tokens.js";

/**
 * ============================================================
 * OTP ATTEMPT CAP — concurrency regression, real database
 * ============================================================
 * Spec section 9: an email-verification OTP is burned after 5 wrong
 * guesses. The cap was enforced with read-compare-then-save, so a burst
 * of parallel requests could all read the same attempt count and each
 * get a guess in. The fix reserves each attempt with an atomic
 * conditional increment before the comparison happens.
 *
 * Requires MONGO_TEST_URI (dedicated test DB; MONGO_URI is ignored).
 * ============================================================
 */

mongoose.set("autoIndex", false);

const TEST_URI = process.env.MONGO_TEST_URI;
const skip = !TEST_URI ? "MONGO_TEST_URI is not set — skipping OTP cap tests" : false;

const REAL_OTP = "482913";
const BURST = 25;

// The parallel burst test needs a MongoDB whose conditional updates are
// atomic under concurrent writers (real MongoDB is; the local FerretDB test
// double is not — see the report). It is opt-in and must be run against a
// real MongoDB before the concurrency property is considered verified.
const concurrencySkip = process.env.MONGO_CONCURRENCY_TESTS === "1"
  ? false
  : "Parallel burst needs real MongoDB (set MONGO_CONCURRENCY_TESTS=1 to run)";

function fakeRes() {
  return {
    statusCode: null,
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

function assertTestDatabase(uri) {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace(/^\//, "");
  if (!dbName || !dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to run: database name "${dbName}" must contain "test".`);
  }
}

function fakeReq(body) {
  return { body, headers: {}, ip: "127.0.0.1", requestId: "otp-test" };
}

async function newUnverifiedUserWithOtp(label) {
  const email = `otp-${label}-${Date.now()}@test.local`;
  const user = await User.create({
    name: "OTP Test User",
    email,
    phone: "",
    password: "password123",
    role: "user",
    isVerified: false,
  });
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        otpHash: hashSecret(REAL_OTP),
        otpExpires: new Date(Date.now() + 10 * 60 * 1000),
        otpPurpose: "email_verification",
        otpAttempts: 0,
      },
    }
  );
  return email;
}

function staleQuery(snapshot) {
  const q = {
    populate() { return q; },
    select() { return q; },
    then(resolve, reject) { return Promise.resolve(snapshot).then(resolve, reject); },
  };
  return q;
}

afterEach(() => mock.restoreAll());

before(async () => {
  if (skip) return;
  assertTestDatabase(TEST_URI);
  await connectTestDatabase(TEST_URI);
});

after(async () => {
  if (skip) return;
  try {
    await mongoose.connection.db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

test("OTP: sequential wrong guesses lock the code after 5 attempts", { skip }, async () => {
  const email = await newUnverifiedUserWithOtp("sequential");
  for (let i = 0; i < 5; i++) {
    await verifyEmail(fakeReq({ email, otp: "000000" }), fakeRes(), (e) => { throw e; });
  }
  const res = fakeRes();
  await verifyEmail(fakeReq({ email, otp: REAL_OTP }), res, (e) => { throw e; });
  assert.equal(res.statusCode, 400, "correct code must be refused after the cap is reached");
  assert.equal((await User.findOne({ email })).isVerified, false);
});

test("OTP: a request that read the code before the cap was reached cannot still verify it", { skip }, async () => {
  // Interleaving: the verify request reads the OTP (0 attempts used), then
  // five wrong guesses commit, then the first request resumes and submits
  // the correct code. The cap must hold against the DATABASE state at the
  // time of the attempt, not the stale snapshot the request started with.
  const email = await newUnverifiedUserWithOtp("stale-read");
  const realFindOne = User.findOne.bind(User);
  const staleSnapshot = await realFindOne({ email }).select(
    "+otpHash +otpExpires +otpPurpose +otpAttempts"
  );

  for (let i = 0; i < 5; i++) {
    await verifyEmail(fakeReq({ email, otp: "000000" }), fakeRes(), (e) => { throw e; });
  }

  let usedStale = false;
  mock.method(User, "findOne", (...args) => {
    if (!usedStale) {
      usedStale = true;
      return staleQuery(staleSnapshot);
    }
    return realFindOne(...args);
  });

  const res = fakeRes();
  await verifyEmail(fakeReq({ email, otp: REAL_OTP }), res, (e) => { throw e; });
  assert.equal(res.statusCode, 400, "stale read allowed a guess after the cap was exhausted");
  assert.equal((await realFindOne({ email })).isVerified, false);
});

test("OTP: a parallel burst of wrong guesses cannot exceed the attempt cap", { skip: concurrencySkip || skip }, async () => {
  const email = await newUnverifiedUserWithOtp("burst");

  await Promise.all(
    Array.from({ length: BURST }, () =>
      verifyEmail(fakeReq({ email, otp: "000000" }), fakeRes(), () => {})
    )
  );

  const res = fakeRes();
  await verifyEmail(fakeReq({ email, otp: REAL_OTP }), res, (e) => { throw e; });
  assert.equal(res.statusCode, 400, "correct code accepted after a parallel burst exceeded the cap");
  assert.equal((await User.findOne({ email })).isVerified, false);
});

test("OTP: a correct code within the cap still verifies", { skip }, async () => {
  const email = await newUnverifiedUserWithOtp("valid");
  await verifyEmail(fakeReq({ email, otp: "111111" }), fakeRes(), () => {});
  const res = fakeRes();
  await verifyEmail(fakeReq({ email, otp: REAL_OTP }), res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  assert.equal((await User.findOne({ email })).isVerified, true);
});

test("OTP: a verified code is single-use", { skip }, async () => {
  const email = await newUnverifiedUserWithOtp("single-use");
  await verifyEmail(fakeReq({ email, otp: REAL_OTP }), fakeRes(), () => {});
  const user = await User.findOne({ email }).select("+otpHash");
  assert.equal(user.otpHash ?? null, null, "OTP hash must be cleared after success");
});

test("phone OTP resends once under concurrent requests and signs in once", { skip: skip || concurrencySkip }, async t => {
  Object.assign(process.env, {
    SMS_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC" + "a".repeat(32),
    TWILIO_MESSAGING_SERVICE_SID: "MG" + "b".repeat(32), TWILIO_AUTH_TOKEN: "test",
    SMS_OTP_TEMPLATE: "{code}", JWT_SECRET: "temporary-otp-integration-test-key-only",
  });
  const messages = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    messages.push(options.body.get("Body"));
    return Response.json({ sid: "SM_test", status: "queued" });
  });
  async function call(handler, payload) {
    const res = fakeRes();
    res.cookie = () => res;
    await handler(fakeReq(payload), res, error => { throw error; });
    return res;
  }
  const start = await call(requestPhoneOtp, { phone: "9123456780" });
  assert.equal(start.statusCode, 200);
  const challengeId = String(start.body.challengeId);
  await OtpChallenge.updateOne({ _id: challengeId }, { $set: { lastSentAt: new Date(Date.now() - 60000) } });
  const replies = await Promise.all(Array.from({ length: 6 }, () => call(resendLoginOtp, { challengeId })));
  assert.deepEqual(replies.map(r => r.statusCode).sort(), [200, 429, 429, 429, 429, 429]);
  assert.equal(messages.length, 2);
  const credentials = { challengeId, code: messages[1] };
  const created = await call(verifyLoginOtp, credentials);
  assert.equal(created.statusCode, 201);
  assert.equal(created.body.user.role, "user");
  assert.equal((await call(verifyLoginOtp, credentials)).statusCode, 400);
});
