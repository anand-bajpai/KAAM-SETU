import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { getHealth, getReadiness } from "../healthController.js";

/**
 * Lightweight mock res — mirrors the pattern already used across this
 * codebase's other unit tests (no supertest/live HTTP server in this
 * sandbox, see rateLimiters.unit.test.js).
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

test("getHealth always returns 200 success:true, regardless of DB state", () => {
  const res = mockRes();
  getHealth({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.status, "ok");
});

test("getHealth never exposes server internals (only success/status/timestamp keys)", () => {
  const res = mockRes();
  getHealth({}, res);
  assert.deepEqual(Object.keys(res.body).sort(), ["status", "success", "timestamp"]);
});

test("getReadiness returns 503 + not_ready when Mongoose is disconnected", () => {
  const originalState = mongoose.connection.readyState;
  Object.defineProperty(mongoose.connection, "readyState", { value: 0, configurable: true });

  const res = mockRes();
  getReadiness({}, res);

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.success, false);
  assert.equal(res.body.status, "not_ready");
  assert.equal(res.body.database, "disconnected");

  Object.defineProperty(mongoose.connection, "readyState", { value: originalState, configurable: true });
});

test("getReadiness returns 200 + ready when Mongoose is connected", () => {
  const originalState = mongoose.connection.readyState;
  Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });

  const res = mockRes();
  getReadiness({}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.status, "ready");
  assert.equal(res.body.database, "connected");

  Object.defineProperty(mongoose.connection, "readyState", { value: originalState, configurable: true });
});

test("getReadiness never exposes MONGO_URI or any connection string", () => {
  const res = mockRes();
  getReadiness({}, res);
  const serialized = JSON.stringify(res.body);
  assert.ok(!serialized.includes("mongodb://"));
  assert.ok(!serialized.includes("mongodb+srv://"));
});
