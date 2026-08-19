import test from "node:test";
import assert from "node:assert/strict";
import { notFound, errorHandler } from "../errorHandler.js";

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

function withEnv(nodeEnv, fn) {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  try {
    fn();
  } finally {
    process.env.NODE_ENV = original;
  }
}

// Silence console.error noise from the 500-path logging during tests.
function silenceConsoleError(fn) {
  const original = console.error;
  console.error = () => {};
  try {
    fn();
  } finally {
    console.error = original;
  }
}

test("notFound forwards a 404 error with the original URL, never exposes internals", () => {
  const req = { originalUrl: "/api/v1/does-not-exist" };
  const res = { status(code) { this.statusCode = code; return this; }, statusCode: null };
  let forwarded = null;

  notFound(req, res, (err) => {
    forwarded = err;
  });

  assert.equal(res.statusCode, 404);
  assert.ok(forwarded instanceof Error);
  assert.match(forwarded.message, /\/api\/v1\/does-not-exist/);
});

test("errorHandler: CastError on ObjectId -> 400 with safe message", () => {
  const err = Object.assign(new Error("Cast to ObjectId failed"), { name: "CastError", kind: "ObjectId", value: "not-an-id" });
  const res = mockRes();

  errorHandler(err, {}, res, () => {});

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Invalid id/);
});

test("errorHandler: Mongoose ValidationError -> 400, flattened field messages", () => {
  const err = Object.assign(new Error("Validation failed"), {
    name: "ValidationError",
    errors: {
      name: { message: "Name must contain at least 2 characters" },
      email: { message: "Email is required" },
    },
  });
  const res = mockRes();

  errorHandler(err, {}, res, () => {});

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Name must contain at least 2 characters/);
  assert.match(res.body.message, /Email is required/);
});

test("errorHandler: Mongo duplicate key (11000) -> 409, never exposes raw driver text", () => {
  const err = Object.assign(new Error("E11000 duplicate key error collection: kaamsetu.users index: email_1 dup key: { email: \"x@x.com\" }"), {
    code: 11000,
    keyPattern: { email: 1 },
  });
  const res = mockRes();

  errorHandler(err, {}, res, () => {});

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.success, false);
  assert.doesNotMatch(res.body.message, /E11000/);
  assert.doesNotMatch(res.body.message, /kaamsetu\.users/);
  assert.match(res.body.message, /email/);
});

// ----------------------------------------------------------
// PHASE 10D-1 — JWT error handling (defense in depth)
// ----------------------------------------------------------

test("errorHandler: JsonWebTokenError -> 401, generic message, no token/secret leakage", () => {
  const err = Object.assign(new Error("invalid signature"), { name: "JsonWebTokenError" });
  const res = mockRes();

  silenceConsoleError(() => errorHandler(err, {}, res, () => {}));

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
  assert.doesNotMatch(res.body.message, /signature/);
  assert.equal(res.body.message, "Not authorized — invalid or expired token");
});

test("errorHandler: TokenExpiredError -> 401, does not reveal expiry details", () => {
  const err = Object.assign(new Error("jwt expired"), { name: "TokenExpiredError", expiredAt: new Date() });
  const res = mockRes();

  silenceConsoleError(() => errorHandler(err, {}, res, () => {}));

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
  assert.equal(res.body.message, "Not authorized — invalid or expired token");
  assert.equal(res.body.expiredAt, undefined);
});

test("errorHandler: NotBeforeError -> 401 with the same generic message", () => {
  const err = Object.assign(new Error("jwt not active"), { name: "NotBeforeError" });
  const res = mockRes();

  silenceConsoleError(() => errorHandler(err, {}, res, () => {}));

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, "Not authorized — invalid or expired token");
});

// ----------------------------------------------------------
// Generic 500 sanitization
// ----------------------------------------------------------

test("errorHandler: unknown 500 error in production hides the real message and stack", () => {
  const err = new Error("ECONNREFUSED mongodb://admin:supersecret@cluster/db");
  const res = mockRes();

  withEnv("production", () => {
    silenceConsoleError(() => errorHandler(err, {}, res, () => {}));
  });

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, "Internal server error");
  assert.equal(res.body.stack, undefined);
  assert.doesNotMatch(JSON.stringify(res.body), /supersecret/);
});

test("errorHandler: unknown 500 error in development includes message + stack for debugging", () => {
  const err = new Error("something broke");
  const res = mockRes();

  withEnv("development", () => {
    silenceConsoleError(() => errorHandler(err, {}, res, () => {}));
  });

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, "something broke");
  assert.notEqual(res.body.stack, undefined);
});

test("errorHandler: operational 4xx errors (custom AppError) show their own message even in production", () => {
  const err = Object.assign(new Error("Missing required permission: 'view_dashboard'"), { statusCode: 403 });
  const res = mockRes();

  withEnv("production", () => {
    silenceConsoleError(() => errorHandler(err, {}, res, () => {}));
  });

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, "Missing required permission: 'view_dashboard'");
});

// ----------------------------------------------------------
// PHASE 10D-2 — requestId correlation
// ----------------------------------------------------------

test("errorHandler: includes requestId in the JSON response when present on req", () => {
  const err = Object.assign(new Error("something broke"), { statusCode: 400 });
  const res = mockRes();

  silenceConsoleError(() => errorHandler(err, { requestId: "req-abc-123" }, res, () => {}));

  assert.equal(res.body.requestId, "req-abc-123");
});

test("errorHandler: still responds safely when req has no requestId (e.g. bare object in a test)", () => {
  const err = Object.assign(new Error("something broke"), { statusCode: 400 });
  const res = mockRes();

  silenceConsoleError(() => errorHandler(err, {}, res, () => {}));

  assert.equal(res.body.requestId, undefined);
  assert.equal(res.statusCode, 400);
});

test("errorHandler: production 500 response never leaks the stack even though it's logged server-side", () => {
  const err = new Error("ECONNREFUSED mongodb://admin:supersecret@cluster/db");
  const res = mockRes();

  withEnv("production", () => {
    silenceConsoleError(() => errorHandler(err, { requestId: "req-xyz", method: "GET", path: "/api/v1/bookings" }, res, () => {}));
  });

  assert.equal(res.body.requestId, "req-xyz");
  assert.equal(res.body.stack, undefined);
  assert.doesNotMatch(JSON.stringify(res.body), /supersecret/);
});
