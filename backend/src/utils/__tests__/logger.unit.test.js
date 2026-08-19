import test from "node:test";
import assert from "node:assert/strict";
import logger, { redact } from "../logger.js";

function withEnv(vars, fn) {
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
    fn();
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

// ----------------------------------------------------------
// redact()
// ----------------------------------------------------------

test("redact: strips known sensitive key names, case-insensitively", () => {
  const out = redact({ password: "hunter2", OTP: "123456", jwtToken: "abc.def.ghi", ok: "fine" });
  assert.equal(out.password, "[REDACTED]");
  assert.equal(out.OTP, "[REDACTED]");
  assert.equal(out.jwtToken, "[REDACTED]");
  assert.equal(out.ok, "fine");
});

test("redact: strips nested sensitive keys", () => {
  const out = redact({ user: { email: "a@b.com", accessToken: "secret" } });
  assert.equal(out.user.email, "a@b.com");
  assert.equal(out.user.accessToken, "[REDACTED]");
});

test("redact: reduces an Error to name/message only (never a raw stack)", () => {
  const err = new Error("boom");
  const out = redact({ error: err });
  assert.equal(out.error.name, "Error");
  assert.equal(out.error.message, "boom");
  assert.equal(out.error.stack, undefined);
});

test("redact: never throws on circular-ish/odd input", () => {
  const circular = {};
  circular.self = circular;
  assert.doesNotThrow(() => redact({ circular }));
});

test("redact: recognizes common sensitive field variants (mongo uri, card, cvv, secret, cookie, authorization)", () => {
  const out = redact({
    MONGO_URI: "mongodb+srv://user:pass@host/db",
    cardNumber: "4111111111111111",
    cvv: "123",
    apiSecret: "shh",
    cookie: "session=abc",
    authorization: "Bearer xyz",
  });
  for (const key of Object.keys(out)) {
    assert.equal(out[key], "[REDACTED]", `expected ${key} to be redacted`);
  }
});

// ----------------------------------------------------------
// level filtering
// ----------------------------------------------------------

test("logger: suppresses debug logs when LOG_LEVEL is 'info' (the default)", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "development" }, () => {
    const calls = captureConsole(() => logger.debug("should not appear"));
    assert.equal(calls.log.length, 0);
    assert.equal(calls.error.length, 0);
  });
});

test("logger: emits info logs at the default level", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "development" }, () => {
    const calls = captureConsole(() => logger.info("hello"));
    assert.equal(calls.log.length, 1);
  });
});

test("logger: LOG_LEVEL=debug allows debug logs through", () => {
  withEnv({ LOG_LEVEL: "debug", NODE_ENV: "development" }, () => {
    const calls = captureConsole(() => logger.debug("visible now"));
    assert.equal(calls.log.length, 1);
  });
});

test("logger: an invalid LOG_LEVEL falls back to 'info' rather than throwing or silencing everything", () => {
  withEnv({ LOG_LEVEL: "not-a-real-level", NODE_ENV: "development" }, () => {
    const calls = captureConsole(() => {
      logger.debug("suppressed");
      logger.info("visible");
    });
    assert.equal(calls.log.length, 1);
  });
});

// ----------------------------------------------------------
// output shape
// ----------------------------------------------------------

test("logger: production output is a single-line JSON object with level/message/timestamp", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const calls = captureConsole(() => logger.info("Request completed", { requestId: "abc", statusCode: 200 }));
    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.level, "info");
    assert.equal(parsed.message, "Request completed");
    assert.equal(parsed.requestId, "abc");
    assert.equal(parsed.statusCode, 200);
    assert.ok(parsed.timestamp);
  });
});

test("logger: warn/error route to console.error (stderr-equivalent), info/debug to console.log", () => {
  withEnv({ LOG_LEVEL: "debug", NODE_ENV: "development" }, () => {
    const calls = captureConsole(() => {
      logger.info("info line");
      logger.warn("warn line");
      logger.error("error line");
    });
    assert.equal(calls.log.length, 1);
    assert.equal(calls.error.length, 2);
  });
});

test("logger: redacts sensitive fields even when passed directly to a log call", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const calls = captureConsole(() => logger.error("Login failed", { email: "a@b.com", password: "hunter2" }));
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.password, "[REDACTED]");
    assert.equal(parsed.email, "a@b.com");
  });
});

test("logger: never throws even if console itself throws", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const originalLog = console.log;
    console.log = () => {
      throw new Error("stdout is broken");
    };
    try {
      assert.doesNotThrow(() => logger.info("should not crash the caller"));
    } finally {
      console.log = originalLog;
    }
  });
});
