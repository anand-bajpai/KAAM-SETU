import test from "node:test";
import assert from "node:assert/strict";
import { resolveTrustProxy } from "../trustProxy.js";

test("resolveTrustProxy: unset -> undefined (leaves Express's safe 'false' default in place)", () => {
  assert.equal(resolveTrustProxy(undefined), undefined);
});

test("resolveTrustProxy: 'false' -> boolean false", () => {
  assert.equal(resolveTrustProxy("false"), false);
});

test("resolveTrustProxy: 'true' -> boolean true", () => {
  assert.equal(resolveTrustProxy("true"), true);
});

test("resolveTrustProxy: a small integer string -> a number (hop count)", () => {
  assert.equal(resolveTrustProxy("1"), 1);
  assert.equal(resolveTrustProxy("2"), 2);
  assert.equal(typeof resolveTrustProxy("1"), "number");
});

test("resolveTrustProxy: anything else (CIDR/IP list) is passed through as-is for Express/proxy-addr to interpret", () => {
  assert.equal(resolveTrustProxy("loopback"), "loopback");
  assert.equal(resolveTrustProxy("10.0.0.0/8"), "10.0.0.0/8");
});
