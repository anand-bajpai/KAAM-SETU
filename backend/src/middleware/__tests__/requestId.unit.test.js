import test from "node:test";
import assert from "node:assert/strict";
import { requestId, getRequestDurationMs } from "../requestId.js";

function mockReq(headers = {}) {
  return { headers };
}

function mockRes() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
}

test("requestId: generates a requestId when none is supplied", () => {
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;

  requestId(req, res, () => {
    nextCalled = true;
  });

  assert.ok(nextCalled);
  assert.ok(req.requestId);
  assert.equal(typeof req.requestId, "string");
});

test("requestId: sets the X-Request-ID response header", () => {
  const req = mockReq();
  const res = mockRes();

  requestId(req, res, () => {});

  assert.equal(res.headers["X-Request-ID"], req.requestId);
});

test("requestId: reuses a safe client-supplied X-Request-ID", () => {
  const req = mockReq({ "x-request-id": "client-abc-123" });
  const res = mockRes();

  requestId(req, res, () => {});

  assert.equal(req.requestId, "client-abc-123");
  assert.equal(res.headers["X-Request-ID"], "client-abc-123");
});

test("requestId: does not use user identity — two different fresh requests never collide", () => {
  const req1 = mockReq();
  const res1 = mockRes();
  const req2 = mockReq();
  const res2 = mockRes();

  requestId(req1, res1, () => {});
  requestId(req2, res2, () => {});

  assert.notEqual(req1.requestId, req2.requestId);
});

test("requestId: rejects an unsafe client-supplied id (control characters) and generates a fresh one instead", () => {
  const req = mockReq({ "x-request-id": "abc\r\nX-Injected: evil" });
  const res = mockRes();

  requestId(req, res, () => {});

  assert.notEqual(req.requestId, "abc\r\nX-Injected: evil");
  assert.doesNotMatch(req.requestId, /\r|\n/);
});

test("requestId: rejects an oversized client-supplied id", () => {
  const req = mockReq({ "x-request-id": "a".repeat(500) });
  const res = mockRes();

  requestId(req, res, () => {});

  assert.notEqual(req.requestId.length, 500);
});

test("getRequestDurationMs: returns a non-negative number after requestId() has run", async () => {
  const req = mockReq();
  const res = mockRes();

  requestId(req, res, () => {});
  await new Promise((resolve) => setTimeout(resolve, 5));

  const duration = getRequestDurationMs(req);
  assert.equal(typeof duration, "number");
  assert.ok(duration >= 0);
});

test("getRequestDurationMs: returns null for a req that was never stamped", () => {
  assert.equal(getRequestDurationMs({}), null);
  assert.equal(getRequestDurationMs(null), null);
});
