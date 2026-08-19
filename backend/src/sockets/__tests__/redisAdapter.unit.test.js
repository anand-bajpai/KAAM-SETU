import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { initSocket, getSocketAdapterStatus, closeSocketAdapter } from "../index.js";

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

test("getSocketAdapterStatus: 'not_configured' before initSocket() has ever run, when REDIS_URL is unset", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    assert.equal(getSocketAdapterStatus(), "not_configured");
  });
});

// initSocket() is a module-level singleton (`if (io) return io`), so this
// suite only calls it once, at the end, to avoid interfering with the
// "before init" assertion above and any other test file's expectations.
test("initSocket: with REDIS_URL unset, boots successfully with no adapter (single-instance mode) and status stays 'not_configured'", async () => {
  await withEnv({ REDIS_URL: undefined, CLIENT_URL: "http://localhost:5173" }, async () => {
    const httpServer = http.createServer();
    const io = initSocket(httpServer, ["http://localhost:5173"]);

    assert.ok(io);
    assert.equal(getSocketAdapterStatus(), "not_configured");

    // Never configured -> closeSocketAdapter() must be a safe no-op.
    await assert.doesNotReject(closeSocketAdapter());

    await new Promise((resolve) => io.close(() => resolve()));
  });
});
