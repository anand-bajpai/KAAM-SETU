import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { registerConnectionLifecycleLogging, scrubConnectionString, connectDB } from "../db.js";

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

// registerConnectionLifecycleLogging() is idempotent and side-effect-free
// beyond attaching listeners — safe to call repeatedly across tests
// without ever opening a real DB connection (that only happens inside
// connectDB()'s own mongoose.connect() call, which these tests never
// invoke).
registerConnectionLifecycleLogging();

test("MongoDB 'connected' event logs a safe info line", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const calls = captureConsole(() => mongoose.connection.emit("connected"));
    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.level, "info");
    assert.equal(parsed.message, "MongoDB connected");
  });
});

test("MongoDB 'disconnected' event logs at 'warn'", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const calls = captureConsole(() => mongoose.connection.emit("disconnected"));
    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.level, "warn");
    assert.equal(parsed.message, "MongoDB disconnected");
  });
});

test("MongoDB 'reconnected' event logs at 'info'", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const calls = captureConsole(() => mongoose.connection.emit("reconnected"));
    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.message, "MongoDB reconnected");
  });
});

test("MongoDB 'error' event never leaks the connection string/credentials, even if the error message contains one", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const fakeError = new Error("connection to mongodb+srv://admin:supersecret@cluster0.mongodb.net/db failed");
    const calls = captureConsole(() => mongoose.connection.emit("error", fakeError));
    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.level, "error");
    assert.equal(parsed.message, "MongoDB connection error");
    assert.doesNotMatch(parsed.error, /supersecret/);
    assert.doesNotMatch(parsed.error, /mongodb\+srv:\/\/admin/);
    assert.match(parsed.error, /\[REDACTED\]/);
  });
});

test("registerConnectionLifecycleLogging is idempotent — calling it twice does not double-register listeners", () => {
  const before = mongoose.connection.listenerCount("connected");
  registerConnectionLifecycleLogging();
  registerConnectionLifecycleLogging();
  const after = mongoose.connection.listenerCount("connected");
  assert.equal(after, before);
});

test("scrubConnectionString: redacts a mongodb+srv:// URI with credentials", () => {
  const out = scrubConnectionString("failed: mongodb+srv://admin:pw123@cluster.mongodb.net/kaamsetu");
  assert.doesNotMatch(out, /admin:pw123/);
  assert.match(out, /\[REDACTED\]/);
});

test("scrubConnectionString: redacts a plain mongodb:// URI", () => {
  const out = scrubConnectionString("mongodb://user:pass@localhost:27017/db timed out");
  assert.doesNotMatch(out, /user:pass/);
});

test("scrubConnectionString: leaves an ordinary message untouched", () => {
  assert.equal(scrubConnectionString("connection timed out"), "connection timed out");
});

test("scrubConnectionString: passes through non-string input unchanged", () => {
  assert.equal(scrubConnectionString(undefined), undefined);
  assert.equal(scrubConnectionString(null), null);
});

// ----------------------------------------------------------
// Verification/cleanup follow-up — connectDB() with no MONGO_URI
// ----------------------------------------------------------

test("connectDB: with no MONGO_URI, logs a safe warn via the centralized logger (not a bare console.warn) and never throws", async () => {
  await withEnv({ LOG_LEVEL: "info", NODE_ENV: "production", MONGO_URI: undefined }, async () => {
    let threw = false;
    const realCalls = { log: [], error: [] };
    const originalLog = console.log;
    const originalError = console.error;
    console.log = (...args) => realCalls.log.push(args);
    console.error = (...args) => realCalls.error.push(args);
    try {
      await connectDB();
    } catch {
      threw = true;
    } finally {
      console.log = originalLog;
      console.error = originalError;
    }

    assert.equal(threw, false);
    assert.equal(realCalls.error.length, 1);
    const parsed = JSON.parse(realCalls.error[0][0]);
    assert.equal(parsed.level, "warn");
    assert.match(parsed.message, /MONGO_URI is not set/);
  });
});
