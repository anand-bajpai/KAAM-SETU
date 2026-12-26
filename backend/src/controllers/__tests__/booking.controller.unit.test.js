import test from "node:test";
import assert from "node:assert/strict";
import Booking from "../../models/Booking.js";
import User from "../../models/User.js";
import Notification from "../../models/Notification.js";
import Category from "../../models/Category.js";
import queueService from "../../services/queueService.js";
import {
  createBooking,
  acceptBooking,
  rejectBooking,
  startBooking,
  completeBooking,
  cancelBooking,
  getBookingById,
} from "../booking.controller.js";

/**
 * ============================================================
 * PHASE 14A — booking.controller.js unit tests
 * ============================================================
 * No live MongoDB/Redis in this sandbox (same constraint noted in
 * adminBooking.service.unit.test.js and category.service.unit.test.js)
 * — Booking/User/Notification model statics are mocked with
 * `t.mock.method(...)`, mirroring the exact pattern already used in
 * services/__tests__/notification.service.unit.test.js. queueService
 * is left un-mocked in most tests: queueNotificationEmit() already
 * degrades to a no-op inline fallback with no REDIS_URL set (see
 * queueService.js), so it never touches real infrastructure here —
 * only the tests that need to assert on the fire-and-forget
 * notification content mock it explicitly.
 *
 * Controllers are called directly with hand-built req/res objects
 * (same "no supertest in this sandbox" convention as
 * controllers/__tests__/healthController.unit.test.js) — this
 * exercises the exact same authorization/validation/transition logic
 * that `protect`/`authorize` + Express routing would otherwise reach,
 * just without a running HTTP server.
 * ============================================================
 */

function mockRes() {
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

function mockNext() {
  const calls = [];
  const fn = (err) => calls.push(err);
  fn.calls = calls;
  return fn;
}

/** Chainable, awaitable stand-in for a Mongoose Query. */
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
  return {
    _id: "user1",
    role: "user",
    isActive: true,
    // Customers must have a name and email before booking (createBooking checks both).
    name: "Test Customer",
    email: "customer@example.com",
    ...overrides,
  };
}

function fakeAdmin({ permissions = ["manage_bookings"], managedCities = ["Noida"], ...rest } = {}) {
  return {
    _id: "adminX",
    role: "admin",
    isActive: true,
    adminProfile: { managedCities, permissions },
    hasPermission: (p) => permissions.includes(p),
    ...rest,
  };
}

function fakeWorker(overrides = {}) {
  // workerProfile is deep-merged deliberately: spreading `...overrides`
  // after the workerProfile default (rather than before) would let a
  // partial override like { workerProfile: { city: "Pune" } } clobber
  // the whole nested object instead of overriding just `city`.
  const { workerProfile: workerProfileOverrides, ...rest } = overrides;
  return {
    _id: "worker1",
    role: "worker",
    isActive: true,
    name: "Rakesh Kumar",
    ...rest,
    workerProfile: {
      verificationStatus: "approved",
      isAvailable: true,
      categories: ["electrician"],
      city: "Noida",
      rating: 4.5,
      completedJobs: 10,
      ...(workerProfileOverrides || {}),
    },
  };
}

/** save() no-ops so any test that forgot to mock findOneAndUpdate doesn't hang. */
function fakeBooking(overrides = {}) {
  return {
    _id: "booking1",
    user: "user1",
    worker: "worker1",
    category: "electrician",
    description: "Fan repair",
    address: "123 Main St",
    city: "Noida",
    status: "pending",
    ...overrides,
    save: async function () {
      return this;
    },
  };
}

/**
 * createBooking looks for an identical open request before matching a worker.
 * By default there is none; a duplicate test passes `existing` to simulate a retry.
 */
function mockNoOpenBooking(t, existing = null) {
  t.mock.method(Booking, "findOne", () => ({ sort: () => ({ lean: async () => existing }) }));
}

/** createBooking canonicalizes category via the active Category list. */
function mockCategories(t, list = [{ slug: "electrician", name: "Electrician" }, { slug: "ac-repair", name: "AC Repair" }]) {
  t.mock.method(Category, "find", () => ({ select: () => ({ lean: async () => list }) }));
}

function silenceNotifications(t) {
  t.mock.method(Notification, "create", async (doc) => ({ _id: "notif1", createdAt: new Date(), ...doc }));
  t.mock.method(queueService, "queueNotificationEmit", async () => ({ queued: false }));
  // createBooking also fires a separate, fire-and-forget
  // notifyAdminsForCity() call, which does its own User.find(...) to
  // resolve eligible admins — give it a harmless default so tests
  // that don't care about admin fan-out don't hit the real
  // (unmocked, DB-less) User.find. Tests that need User.find for
  // something else (e.g. auto-match worker lookup) simply call
  // t.mock.method(User, "find", ...) again afterwards to override it.
  t.mock.method(User, "find", () => queryResolving([]));
}

/**
 * Every booking-mutating handler fires its Socket.IO notification(s)
 * AFTER responding (fire-and-forget — see notifyBookingEvent's own
 * doc comment in booking.controller.js), so a test can otherwise
 * finish and let node:test restore its mocks before that pending
 * promise resolves, which then hits the REAL (unmocked) Notification/
 * User models and fails with a Mongo buffering timeout. Awaiting a
 * couple of microtask turns after the handler call lets those
 * fire-and-forget promises settle while the mocks are still in place.
 */
async function flushPromises() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

// ============================================================
// STEP 2 — booking creation & validation
// ============================================================

test("createBooking: missing required fields returns 400, never touches the DB", async (t) => {
  const createMock = t.mock.method(Booking, "create", async () => {
    throw new Error("should not be called");
  });
  const req = { user: fakeUser(), body: { category: "electrician" } };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(createMock.mock.callCount(), 0);
});

test("createBooking: a scheduledDate in the past is rejected with 400", async (t) => {
  mockCategories(t);
  silenceNotifications(t);
  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2020-01-01",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /future/);
});

test("createBooking: invalid workerId (bad ObjectId shape) returns 400", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
      workerId: "not-an-object-id",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Invalid workerId/);
});

test("createBooking: explicit workerId that isn't approved is rejected (server re-validates, never trusts the client)", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  t.mock.method(User, "findOne", async () => fakeWorker({ workerProfile: { verificationStatus: "under_review" } }));
  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
      workerId: "507f1f77bcf86cd799439011",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /not yet approved/);
});

test("createBooking: explicit workerId city mismatch is rejected", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  t.mock.method(User, "findOne", async () => fakeWorker({ workerProfile: { city: "Pune" } }));
  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
      workerId: "507f1f77bcf86cd799439011",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /does not serve/);
});

test("createBooking: success with an explicit, eligible workerId — user comes from the session, never the body", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  silenceNotifications(t);
  t.mock.method(User, "findOne", async () => fakeWorker());
  const createMock = t.mock.method(Booking, "create", async (doc) => fakeBooking(doc));

  const req = {
    user: fakeUser({ _id: "realUserId" }),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
      workerId: "507f1f77bcf86cd799439011",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(createMock.mock.callCount(), 1);
  assert.equal(createMock.mock.calls[0].arguments[0].user, "realUserId");
  await flushPromises();
});

test("createBooking: auto-match picks the best eligible worker when workerId is omitted", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  silenceNotifications(t);
  const best = fakeWorker({ _id: "bestWorker" });
  t.mock.method(User, "find", () => queryResolving([best]));
  const createMock = t.mock.method(Booking, "create", async (doc) => fakeBooking(doc));

  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 201);
  assert.equal(createMock.mock.calls[0].arguments[0].worker, "bestWorker");
  await flushPromises();
});

test("createBooking: auto-match with no eligible workers returns 404", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  t.mock.method(User, "find", () => queryResolving([]));

  const req = {
    user: fakeUser(),
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 404);
});

// ============================================================
// STEP 4/5 — worker access & acceptance
// ============================================================

test("createBooking: an unknown category is rejected with 400 and no booking is created", async (t) => {
  mockCategories(t);
  const createMock = t.mock.method(Booking, "create", async () => fakeBooking());

  const req = {
    user: fakeUser(),
    body: { category: "astrologer", description: "x", address: "1 St", city: "Noida", scheduledDate: "2999-01-01" },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /astrologer/);
  assert.equal(createMock.mock.callCount(), 0);
});

test("createBooking: free-text category is canonicalized to the slug before it is stored", async (t) => {
  mockNoOpenBooking(t);
  silenceNotifications(t);
  mockCategories(t);
  t.mock.method(User, "findOne", async () => fakeWorker({ workerProfile: { categories: ["ac-repair"] } }));
  let stored;
  t.mock.method(Booking, "create", async (doc) => {
    stored = doc;
    return fakeBooking({ ...doc, _id: "b9" });
  });

  const req = {
    user: fakeUser(),
    body: {
      workerId: "507f1f77bcf86cd799439011",
      category: "AC Repair",
      description: "Not cooling",
      address: "1 St",
      city: "Noida",
      scheduledDate: "2999-01-01",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 201);
  assert.equal(stored.category, "ac-repair");
  await flushPromises();
});

test("acceptBooking: a worker the booking is not assigned to gets 403 (never 404 leak vs 403 confusion — this endpoint is action-only, so 403 is correct)", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ worker: "worker1", status: "pending" }));

  const req = { params: { id: "booking1" }, user: fakeWorker({ _id: "someOtherWorker" }) };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 403);
});

test("acceptBooking: unknown booking id returns 404", async (t) => {
  t.mock.method(Booking, "findById", async () => null);

  const req = { params: { id: "doesnotexist" }, user: fakeWorker() };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 404);
});

test("acceptBooking: booking not in 'pending' state is rejected with 400", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "accepted" }));

  const req = { params: { id: "booking1" }, user: fakeWorker() };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /'accepted' state/);
});

test("acceptBooking: a worker whose verification has since lapsed cannot accept, even though the booking is still pending", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));

  const req = { params: { id: "booking1" }, user: fakeWorker({ workerProfile: { verificationStatus: "suspended" } }) };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /not currently approved/);
});

test("acceptBooking: success — status flips to accepted via an atomic conditional update, customer is notified", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));
  const updateMock = t.mock.method(Booking, "findOneAndUpdate", async (filter) => {
    assert.equal(filter.status, "pending");
    return fakeBooking({ status: "accepted" });
  });

  const req = { params: { id: "booking1" }, user: fakeWorker() };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.booking.status, "accepted");
  assert.equal(updateMock.mock.callCount(), 1);
  await flushPromises();
});

test("acceptBooking: admin can accept on behalf of the assigned worker", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));
  t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "accepted" }));
  t.mock.method(User, "findById", () => queryResolving({ _id: "worker1", name: "Rakesh Kumar" }));

  const req = { params: { id: "booking1" }, user: fakeAdmin() };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  await flushPromises();
});

test("acceptBooking: an admin without manage_bookings permission gets 403 and nothing is written", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));
  const writeMock = t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "accepted" }));

  const req = { params: { id: "booking1" }, user: fakeAdmin({ permissions: [] }) };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 403);
  assert.equal(writeMock.mock.callCount(), 0);
});

test("acceptBooking: an admin whose managedCities excludes the booking city gets 403", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending", city: "Noida" }));
  const writeMock = t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "accepted" }));

  const req = { params: { id: "booking1" }, user: fakeAdmin({ managedCities: ["Pune"] }) };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 403);
  assert.equal(writeMock.mock.callCount(), 0);
});

test("startBooking: super_admin is not city-restricted", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "accepted", city: "Anywhere" }));
  t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "in_progress" }));

  const req = { params: { id: "booking1" }, user: { _id: "sa1", role: "super_admin", hasPermission: () => true } };
  const res = mockRes();
  await startBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  await flushPromises();
});

test("acceptBooking: duplicate/simultaneous acceptance — only the first request wins, the second gets 400", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));

  // Simulates two concurrent PATCH /accept requests for the same
  // booking racing past the initial status check before either write
  // lands: the atomic findOneAndUpdate is what actually decides the
  // winner. First call "wins" (pending -> accepted), second call's
  // conditional match fails (already accepted) and gets null back.
  let call = 0;
  t.mock.method(Booking, "findOneAndUpdate", async () => {
    call += 1;
    return call === 1 ? fakeBooking({ status: "accepted" }) : null;
  });
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));

  const worker = fakeWorker();
  const res1 = mockRes();
  const res2 = mockRes();

  // Re-mock findById since the second call in the handler (re-fetch
  // current status after a lost race) must reflect the post-race state.
  await acceptBooking({ params: { id: "booking1" }, user: worker }, res1, mockNext());
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "accepted" }));
  await acceptBooking({ params: { id: "booking1" }, user: worker }, res2, mockNext());

  assert.equal(res1.statusCode, 200);
  assert.equal(res2.statusCode, 400);
  assert.match(res2.body.message, /'accepted' state/);
  await flushPromises();
});

// ============================================================
// STEP 3 — status transitions (reject / start / complete)
// ============================================================

test("rejectBooking: only a pending booking can be rejected", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress" }));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: {} };
  const res = mockRes();
  await rejectBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
});

test("rejectBooking: success moves pending -> rejected with a reason", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    assert.equal(update.$set.statusReason, "Too far away");
    return fakeBooking({ status: "rejected", statusReason: "Too far away" });
  });

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: { reason: "Too far away" } };
  const res = mockRes();
  await rejectBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.booking.status, "rejected");
  await flushPromises();
});

test("startBooking: rejects accepted -> in_progress attempted from the wrong state (e.g. still pending)", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "pending" }));

  const req = { params: { id: "booking1" }, user: fakeWorker() };
  const res = mockRes();
  await startBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
});

test("startBooking: success moves accepted -> in_progress", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "accepted" }));
  t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "in_progress" }));

  const req = { params: { id: "booking1" }, user: fakeWorker() };
  const res = mockRes();
  await startBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.booking.status, "in_progress");
  await flushPromises();
});

test("startBooking: only the assigned worker (or staff) may start the job — an unrelated worker gets 403", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ worker: "worker1", status: "accepted" }));

  const req = { params: { id: "booking1" }, user: fakeWorker({ _id: "unrelatedWorker" }) };
  const res = mockRes();
  await startBooking(req, res, mockNext());

  assert.equal(res.statusCode, 403);
});

test("completeBooking: rejects completion attempted before the job was started (accepted, not in_progress)", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "accepted" }));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: {} };
  const res = mockRes();
  await completeBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
});

test("completeBooking: success moves in_progress -> completed, sets completedAt, increments the worker's completedJobs", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress" }));
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    assert.ok(update.$set.completedAt instanceof Date);
    return fakeBooking({ status: "completed", completedAt: update.$set.completedAt, worker: "worker1" });
  });
  const incMock = t.mock.method(User, "findByIdAndUpdate", async () => ({}));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: { price: 500 } };
  const res = mockRes();
  await completeBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.booking.status, "completed");
  assert.equal(incMock.mock.callCount(), 1);
  assert.deepEqual(incMock.mock.calls[0].arguments[1], { $inc: { "workerProfile.completedJobs": 1 } });
  await flushPromises();
});

test("completeBooking: missing price on an unpriced booking is rejected with 400 and nothing is written", async (t) => {
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress" }));
  const writeMock = t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "completed" }));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: {} };
  const res = mockRes();
  await completeBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /price is required/i);
  assert.equal(writeMock.mock.callCount(), 0);
});

for (const [label, bad] of [
  ["zero", 0],
  ["negative", -50],
  ["NaN", NaN],
  ["Infinity", Infinity],
  ["above the cap", 100001],
  ["a non-numeric string", "abc"],
  ["exponent notation", "1e3"],
  ["an object (NoSQL-style payload)", { $gt: 0 }],
  ["a boolean", true],
  ["3 decimal places", "10.999"],
]) {
  test(`completeBooking: price ${label} is rejected with 400 and nothing is written`, async (t) => {
    t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress" }));
    const writeMock = t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "completed" }));

    const req = { params: { id: "booking1" }, user: fakeWorker(), body: { price: bad } };
    const res = mockRes();
    await completeBooking(req, res, mockNext());

    assert.equal(res.statusCode, 400);
    assert.equal(writeMock.mock.callCount(), 0);
  });
}

test("completeBooking: a valid numeric-string price is normalized to a number before it is stored", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress" }));
  let stored;
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    stored = update.$set.price;
    return fakeBooking({ status: "completed", price: stored });
  });
  t.mock.method(User, "findByIdAndUpdate", async () => ({}));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: { price: "499.50" } };
  const res = mockRes();
  await completeBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.strictEqual(stored, 499.5);
  await flushPromises();
});

test("completeBooking: an already-priced booking may be completed without resending a price, and the stored price is left untouched", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findById", async () => fakeBooking({ status: "in_progress", price: 800 }));
  let setFields;
  t.mock.method(Booking, "findOneAndUpdate", async (filter, update) => {
    setFields = update.$set;
    return fakeBooking({ status: "completed", price: 800 });
  });
  t.mock.method(User, "findByIdAndUpdate", async () => ({}));

  const req = { params: { id: "booking1" }, user: fakeWorker(), body: {} };
  const res = mockRes();
  await completeBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.ok(!("price" in setFields));
  await flushPromises();
});

// ============================================================
// STEP 8 — authorization / IDOR
// ============================================================

test("cancelBooking: cannot cancel someone else's booking (scoped query returns nothing -> 404, no IDOR leak)", async (t) => {
  t.mock.method(Booking, "findOne", async (filter) => {
    // The controller scopes the lookup by { _id, user: req.user._id }
    // itself — this stub just plays the role of "no matching doc" for
    // a booking that belongs to a different customer.
    assert.equal(filter.user, "attacker");
    return null;
  });

  const req = { params: { id: "booking1" }, user: fakeUser({ _id: "attacker" }), body: {} };
  const res = mockRes();
  await cancelBooking(req, res, mockNext());

  assert.equal(res.statusCode, 404);
});

test("cancelBooking: cannot cancel a booking that's already in_progress/completed", async (t) => {
  t.mock.method(Booking, "findOne", async () => fakeBooking({ status: "in_progress" }));

  const req = { params: { id: "booking1" }, user: fakeUser(), body: {} };
  const res = mockRes();
  await cancelBooking(req, res, mockNext());

  assert.equal(res.statusCode, 400);
});

test("cancelBooking: success moves pending/accepted -> cancelled and notifies the assigned worker", async (t) => {
  silenceNotifications(t);
  t.mock.method(Booking, "findOne", async () => fakeBooking({ status: "pending" }));
  t.mock.method(Booking, "findOneAndUpdate", async () => fakeBooking({ status: "cancelled" }));

  const req = { params: { id: "booking1" }, user: fakeUser(), body: { reason: "Change of plans" } };
  const res = mockRes();
  await cancelBooking(req, res, mockNext());

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.booking.status, "cancelled");
  await flushPromises();
});

// getBookingById validates req.params.id as a real Mongo ObjectId
// before ever touching the DB — these tests use a valid hex id shape
// throughout (unlike the action-endpoint tests above, which never
// reach an ObjectId check on the raw string).
const VALID_BOOKING_ID = "507f1f77bcf86cd799439099";

test("getBookingById: a user cannot view another customer's booking (404, not 403 — avoids confirming the id exists)", async (t) => {
  t.mock.method(Booking, "findById", () =>
    queryResolving({ _id: VALID_BOOKING_ID, user: { _id: "someoneElse" }, worker: { _id: "worker1" }, city: "Noida" })
  );

  const req = { params: { id: VALID_BOOKING_ID }, user: fakeUser({ _id: "me", role: "user" }) };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 404);
});

test("getBookingById: a worker cannot view a booking assigned to someone else", async (t) => {
  t.mock.method(Booking, "findById", () =>
    queryResolving({ _id: VALID_BOOKING_ID, user: { _id: "cust1" }, worker: { _id: "otherWorker" }, city: "Noida" })
  );

  const req = { params: { id: VALID_BOOKING_ID }, user: fakeWorker({ _id: "me" }) };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 404);
});

test("getBookingById: an admin outside the booking's managed city gets 403, not the booking", async (t) => {
  t.mock.method(Booking, "findById", () =>
    queryResolving({ _id: VALID_BOOKING_ID, user: { _id: "cust1" }, worker: { _id: "worker1" }, city: "Pune" })
  );

  const req = {
    params: { id: VALID_BOOKING_ID },
    user: fakeAdmin({ _id: "admin1", managedCities: ["Noida"] }),
  };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 403);
});

test("getBookingById: an in-city admin WITHOUT manage_bookings gets 403 (Phase 3)", async (t) => {
  t.mock.method(Booking, "findById", () =>
    queryResolving({ _id: VALID_BOOKING_ID, user: { _id: "cust1" }, worker: { _id: "worker1" }, city: "Noida" })
  );

  const req = {
    params: { id: VALID_BOOKING_ID },
    user: fakeAdmin({ _id: "admin2", permissions: ["verify_workers"], managedCities: ["Noida"] }),
  };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /manage_bookings/);
  assert.equal(res.body.booking, undefined);
});

test("getBookingById: the booking's own customer can view it", async (t) => {
  t.mock.method(Booking, "findById", () =>
    queryResolving({ _id: VALID_BOOKING_ID, user: { _id: "me" }, worker: { _id: "worker1" }, city: "Noida" })
  );

  const req = { params: { id: VALID_BOOKING_ID }, user: fakeUser({ _id: "me", role: "user" }) };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 200);
});

test("getBookingById: an invalid (malformed) booking id returns 400, never hits the DB", async (t) => {
  const findMock = t.mock.method(Booking, "findById", () => queryResolving(null));

  const req = { params: { id: "not-a-valid-id" }, user: fakeUser() };
  const res = mockRes();
  await getBookingById(req, res, mockNext());

  assert.equal(res.statusCode, 400);
  assert.equal(findMock.mock.callCount(), 0);
});


// ============================================================
// Duplicate guard and business-time scheduling (audit fixes)
// ============================================================

test("createBooking: an identical open request is returned as a duplicate (200) and nothing new is created", async (t) => {
  const existing = { _id: "booking-existing", status: "pending", category: "electrician" };
  mockCategories(t);
  silenceNotifications(t);
  mockNoOpenBooking(t, existing);
  const createMock = t.mock.method(Booking, "create", async () => {
    throw new Error("must not create a second booking");
  });
  const req = {
    user: { _id: "user1", role: "user", name: "Test Customer", email: "customer@example.com" },
    body: {
      category: "electrician",
      description: "Fan repair",
      address: "123 Main St",
      city: "Noida",
      scheduledDate: "2099-01-01",
      scheduledTime: "10:00",
    },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.duplicate, true);
  assert.equal(res.body.booking._id, "booking-existing");
  assert.equal(createMock.mock.callCount(), 0);
});

test("createBooking: the duplicate lookup is scoped to this customer, slot and address", async (t) => {
  mockCategories(t);
  silenceNotifications(t);
  let query;
  t.mock.method(Booking, "findOne", (q) => {
    query = q;
    return { sort: () => ({ lean: async () => null }) };
  });
  t.mock.method(Booking, "create", async () => ({ _id: "b2", scheduledFor: new Date(), createdAt: new Date() }));
  const req = {
    user: { _id: "user9", role: "user", name: "Test Customer", email: "customer@example.com" },
    body: { category: "electrician", description: "x", address: "A-1 Sector 4", city: "Noida", scheduledDate: "2099-01-01", scheduledTime: "10:00", workerId: undefined },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());
  await flushPromises();
  assert.equal(String(query.user), "user9");
  assert.equal(query.address, "A-1 Sector 4");
  assert.equal(query.city, "Noida");
  assert.deepEqual(query.status, { $in: ["pending", "accepted", "in_progress"] });
  assert.ok(query.createdAt.$gte instanceof Date);
});

test("createBooking: a customer without a name or email is asked to add them, and no booking is created", async (t) => {
  let created = false;
  t.mock.method(Booking, "create", async () => {
    created = true;
    return {};
  });
  const res = mockRes();
  await createBooking(
    {
      user: fakeUser({ name: undefined, email: undefined }),
      body: { category: "electrician", description: "Fan not working", address: "A-12 Main Road", city: "Sitapur", scheduledDate: "2099-01-01", scheduledTime: "10:00" },
    },
    res,
    mockNext()
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /name and email/);
  assert.equal(created, false);
});

test("createBooking: a quick job is stored with an offer deadline about five minutes out", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  silenceNotifications(t);
  t.mock.method(User, "find", () => queryResolving([fakeWorker({ _id: "bestWorker" })]));
  const createMock = t.mock.method(Booking, "create", async (doc) => fakeBooking(doc));

  const before = Date.now();
  const req = {
    user: fakeUser(),
    body: { category: "electrician", description: "Fan not working", address: "123 Main St", city: "Noida", scheduledDate: "2099-01-01", quickJob: true },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 201);
  const stored = createMock.mock.calls[0].arguments[0];
  assert.equal(stored.quickJob, true);
  const alert = Notification.create.mock.calls[0].arguments[0].data;
  assert.equal(alert.city, "Noida");
  assert.equal(alert.address, undefined);
  assert.equal(alert.phone, undefined);
  const expiresInMs = stored.quickJobExpiresAt.getTime() - before;
  assert.ok(expiresInMs > 4 * 60 * 1000 && expiresInMs <= 5 * 60 * 1000 + 1000, `expires in ${expiresInMs}ms`);
  await flushPromises();
});

test("createBooking: an ordinary booking carries no quick-job fields", async (t) => {
  mockNoOpenBooking(t);
  mockCategories(t);
  silenceNotifications(t);
  t.mock.method(User, "find", () => queryResolving([fakeWorker({ _id: "bestWorker" })]));
  const createMock = t.mock.method(Booking, "create", async (doc) => fakeBooking(doc));

  const req = {
    user: fakeUser(),
    body: { category: "electrician", description: "Fan not working", address: "123 Main St", city: "Noida", scheduledDate: "2099-01-01" },
  };
  const res = mockRes();
  await createBooking(req, res, mockNext());

  assert.equal(res.statusCode, 201);
  const stored = createMock.mock.calls[0].arguments[0];
  assert.equal("quickJob" in stored, false);
  assert.equal("quickJobExpiresAt" in stored, false);
  await flushPromises();
});

test("acceptBooking: a quick job whose offer has expired is refused with 410 and not written", async (t) => {
  t.mock.method(Booking, "findById", async () =>
    fakeBooking({
      worker: "worker1",
      status: "pending",
      quickJob: true,
      quickJobExpiresAt: new Date(Date.now() - 1000),
    })
  );
  let wrote = false;
  t.mock.method(Booking, "findOneAndUpdate", async () => {
    wrote = true;
    return null;
  });

  const req = { params: { id: "booking1" }, user: fakeWorker() };
  const res = mockRes();
  await acceptBooking(req, res, mockNext());

  assert.equal(res.statusCode, 410);
  assert.match(res.body.message, /expired/);
  assert.equal(wrote, false);
});
