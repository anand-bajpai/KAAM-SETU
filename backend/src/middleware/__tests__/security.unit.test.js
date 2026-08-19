import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeMongoQuery, preventParameterPollution } from "../security.js";

test("sanitizeMongoQuery and preventParameterPollution are valid Express middleware", () => {
  assert.equal(typeof sanitizeMongoQuery, "function");
  assert.equal(typeof preventParameterPollution, "function");
});

test("sanitizeMongoQuery strips a $ operator key from req.body", (t, done) => {
  const req = { body: { email: { $ne: null }, password: "hunter2" }, query: {}, params: {} };
  const res = {};

  sanitizeMongoQuery(req, res, () => {
    // The prohibited key is removed/renamed — either way, the literal
    // "$ne" key must never survive to reach a controller/Model call.
    assert.ok(!Object.prototype.hasOwnProperty.call(req.body.email, "$ne"));
    assert.equal(req.body.password, "hunter2"); // legitimate fields untouched
    done();
  });
});

test("sanitizeMongoQuery strips a $where operator from req.query", (t, done) => {
  const req = { body: {}, query: { $where: "this.password.length > 0" }, params: {} };
  const res = {};

  sanitizeMongoQuery(req, res, () => {
    assert.ok(!Object.prototype.hasOwnProperty.call(req.query, "$where"));
    done();
  });
});

test("sanitizeMongoQuery leaves ordinary query/body values untouched", (t, done) => {
  const req = { body: { name: "Rahul" }, query: { search: "plumber", city: "Gorakhpur" }, params: { id: "abc123" } };
  const res = {};

  sanitizeMongoQuery(req, res, () => {
    assert.equal(req.body.name, "Rahul");
    assert.equal(req.query.search, "plumber");
    assert.equal(req.query.city, "Gorakhpur");
    assert.equal(req.params.id, "abc123");
    done();
  });
});

test("preventParameterPollution collapses a duplicated query param to its last value", (t, done) => {
  const req = { query: { city: ["Gorakhpur", "Lucknow"] }, body: {}, headers: {} };
  const res = {};

  preventParameterPollution(req, res, () => {
    assert.equal(typeof req.query.city, "string");
    assert.equal(req.query.city, "Lucknow");
    done();
  });
});

test("preventParameterPollution leaves single-value query params untouched", (t, done) => {
  const req = { query: { city: "Gorakhpur", page: "2" }, body: {}, headers: {} };
  const res = {};

  preventParameterPollution(req, res, () => {
    assert.equal(req.query.city, "Gorakhpur");
    assert.equal(req.query.page, "2");
    done();
  });
});

// ----------------------------------------------------------
// PHASE 10D-2 cleanup — safe technical logging on sanitize
// ----------------------------------------------------------

function captureConsole(fn) {
  const calls = { log: [], error: [] };
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => calls.log.push(args);
  console.error = (...args) => calls.error.push(args);
  try {
    fn();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  return calls;
}

function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    process.env[key] = vars[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
}

test("sanitizeMongoQuery logs the sanitize event with requestId/method/path/key — never req.originalUrl or the stripped value", (t, done) => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const req = {
      body: { email: { $where: "this.password.length > 0 && sensitiveSecretValue" } },
      query: {},
      params: {},
      method: "POST",
      path: "/api/v1/auth/login",
      originalUrl: "/api/v1/auth/login?token=leaked-secret-token-xyz",
      requestId: "req-security-test-1",
    };
    const res = {};
    let nextCalled = false;

    const calls = captureConsole(() => {
      sanitizeMongoQuery(req, res, () => {
        nextCalled = true;
      });
    });

    assert.ok(nextCalled);
    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.level, "warn");
    assert.equal(parsed.requestId, "req-security-test-1");
    assert.equal(parsed.method, "POST");
    assert.equal(parsed.path, "/api/v1/auth/login");
    assert.equal(parsed.source, "body");
    // Never the query string / full URL...
    assert.equal(parsed.originalUrl, undefined);
    assert.doesNotMatch(JSON.stringify(parsed), /leaked-secret-token-xyz/);
    // ...and never the actual injected payload value.
    assert.doesNotMatch(JSON.stringify(parsed), /sensitiveSecretValue/);
    done();
  });
});

test("sanitizeMongoQuery does not log anything when nothing needed sanitizing", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const req = { body: { name: "Rahul" }, query: {}, params: {}, method: "POST", path: "/api/v1/users", requestId: "req-2" };
    const res = {};

    const calls = captureConsole(() => {
      sanitizeMongoQuery(req, res, () => {});
    });

    assert.equal(calls.log.length, 0);
    assert.equal(calls.error.length, 0);
  });
});
