import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { requestLogger } from "../requestLogger.js";
import { requestId } from "../requestId.js";

async function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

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

/**
 * A minimal req/res pair that behaves enough like Express for this
 * middleware: `res` is an EventEmitter (so `res.on("finish", ...)`
 * works) and carries a real requestId/timing stamp from the actual
 * requestId middleware, exactly like the real pipeline in server.js.
 */
function buildReqRes({ method = "GET", path = "/api/v1/bookings", body = {} } = {}) {
  const req = { headers: {}, method, path, originalUrl: path, ip: "127.0.0.1", body };
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.setHeader = function setHeader(name, value) {
    this.headers[name] = value;
  };
  requestId(req, res, () => {});
  return { req, res };
}

function runMiddleware(req, res) {
  return new Promise((resolve) => {
    requestLogger(req, res, () => resolve());
  });
}

test("requestLogger: logs a completed request with requestId/method/path/statusCode/durationMs", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production", LOG_REQUESTS: undefined, SLOW_REQUEST_MS: undefined }, async () => {
    const { req, res } = buildReqRes({ method: "GET", path: "/api/v1/bookings" });
    await runMiddleware(req, res);

    const calls = captureConsole(() => {
      res.statusCode = 200;
      res.emit("finish");
    });

    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.message, "Request completed");
    assert.equal(parsed.requestId, req.requestId);
    assert.equal(parsed.method, "GET");
    assert.equal(parsed.path, "/api/v1/bookings");
    assert.equal(parsed.statusCode, 200);
    assert.equal(typeof parsed.durationMs, "number");
  });
});

test("requestLogger: never includes a body field, even for a sensitive auth path", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, async () => {
    const { req, res } = buildReqRes({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { email: "a@b.com", password: "hunter2" },
    });
    await runMiddleware(req, res);

    const calls = captureConsole(() => {
      res.statusCode = 200;
      res.emit("finish");
    });

    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.body, undefined);
    assert.equal(parsed.password, undefined);
    assert.doesNotMatch(JSON.stringify(parsed), /hunter2/);
  });
});

test("requestLogger: logs a slow request at 'warn' when it exceeds SLOW_REQUEST_MS", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production", SLOW_REQUEST_MS: "5" }, async () => {
    const { req, res } = buildReqRes();
    await runMiddleware(req, res);
    await new Promise((resolve) => setTimeout(resolve, 15));

    const calls = captureConsole(() => {
      res.statusCode = 200;
      res.emit("finish");
    });

    assert.equal(calls.log.length, 0);
    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.level, "warn");
    assert.equal(parsed.message, "Slow request");
  });
});

test("requestLogger: a fast request under the threshold logs at 'info', not 'warn'", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production", SLOW_REQUEST_MS: "60000" }, async () => {
    const { req, res } = buildReqRes();
    await runMiddleware(req, res);

    const calls = captureConsole(() => {
      res.statusCode = 200;
      res.emit("finish");
    });

    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.level, "info");
  });
});

test("requestLogger: LOG_REQUESTS=false disables the completion log entirely", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production", LOG_REQUESTS: "false" }, async () => {
    const { req, res } = buildReqRes();
    await runMiddleware(req, res);

    const calls = captureConsole(() => {
      res.statusCode = 200;
      res.emit("finish");
    });

    assert.equal(calls.log.length, 0);
    assert.equal(calls.error.length, 0);
  });
});

test("requestLogger: calls next() synchronously without waiting for the response to finish", async () => {
  const { req, res } = buildReqRes();
  let nextCalled = false;
  requestLogger(req, res, () => {
    nextCalled = true;
  });
  assert.ok(nextCalled);
});
