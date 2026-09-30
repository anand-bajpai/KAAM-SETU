import test, { mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import RefreshToken from "../../models/RefreshToken.js";
import User from "../../models/User.js";
import { rotateSession, revokeSession, refreshCookieOptions, SessionError } from "../session.service.js";
import { hashSecret } from "../../utils/tokens.js";

afterEach(() => mock.restoreAll());

const uid = () => new mongoose.Types.ObjectId();
const rec = (over = {}) => ({
  _id: uid(), user: uid(), family: "fam-1", tokenHash: hashSecret("raw"),
  expiresAt: new Date(Date.now() + 86400000), revokedAt: null, replacedByHash: null, ...over,
});

test("cookie options: httpOnly, scoped to /api/v1/auth, none+secure in production", () => {
  const prev = { e: process.env.NODE_ENV, s: process.env.REFRESH_COOKIE_SAMESITE };
  process.env.NODE_ENV = "production"; delete process.env.REFRESH_COOKIE_SAMESITE;
  let o = refreshCookieOptions();
  assert.equal(o.httpOnly, true); assert.equal(o.secure, true); assert.equal(o.sameSite, "none"); assert.equal(o.path, "/api/v1/auth");
  process.env.NODE_ENV = "development";
  o = refreshCookieOptions();
  assert.equal(o.sameSite, "lax"); assert.equal(o.secure, false);
  process.env.REFRESH_COOKIE_SAMESITE = "strict";
  assert.equal(refreshCookieOptions().sameSite, "strict");
  process.env.NODE_ENV = prev.e; prev.s === undefined ? delete process.env.REFRESH_COOKIE_SAMESITE : (process.env.REFRESH_COOKIE_SAMESITE = prev.s);
});

test("rotateSession rejects missing / non-string / oversized tokens without a DB call", async () => {
  const find = mock.method(RefreshToken, "findOne", async () => { throw new Error("should not be called"); });
  for (const bad of [undefined, null, "", 123, "x".repeat(600)]) {
    await assert.rejects(() => rotateSession(bad, {}), (e) => e instanceof SessionError && e.statusCode === 401);
  }
  assert.equal(find.mock.callCount(), 0);
});

test("rotateSession rejects an unknown token", async () => {
  mock.method(RefreshToken, "findOne", async () => null);
  await assert.rejects(() => rotateSession("raw", {}), SessionError);
});

test("rotateSession: reuse of a revoked token outside grace revokes the whole family", async () => {
  const r = rec({ revokedAt: new Date(Date.now() - 60000), replacedByHash: "next" });
  mock.method(RefreshToken, "findOne", async () => r);
  const upd = mock.method(RefreshToken, "updateMany", async () => ({}));
  await assert.rejects(() => rotateSession("raw", {}), (e) => e.statusCode === 401 && e.code === "REFRESH_INVALID");
  assert.deepEqual(upd.mock.calls[0].arguments[0], { family: "fam-1", revokedAt: null });
});

test("rotateSession: reuse inside the grace window is a retryable 409, family kept", async () => {
  const r = rec({ revokedAt: new Date(Date.now() - 1000), replacedByHash: "next" });
  mock.method(RefreshToken, "findOne", async () => r);
  const upd = mock.method(RefreshToken, "updateMany", async () => ({}));
  await assert.rejects(() => rotateSession("raw", {}), (e) => e.statusCode === 409 && e.code === "REFRESH_IN_PROGRESS");
  assert.equal(upd.mock.callCount(), 0);
});

test("rotateSession rejects expired tokens", async () => {
  mock.method(RefreshToken, "findOne", async () => rec({ expiresAt: new Date(Date.now() - 1000) }));
  await assert.rejects(() => rotateSession("raw", {}), SessionError);
});

test("rotateSession: deactivated user gets the family revoked and is rejected", async () => {
  mock.method(RefreshToken, "findOne", async () => rec());
  mock.method(User, "findById", async () => ({ _id: uid(), isActive: false }));
  const upd = mock.method(RefreshToken, "updateMany", async () => ({}));
  await assert.rejects(() => rotateSession("raw", {}), SessionError);
  assert.equal(upd.mock.callCount(), 1);
});

test("rotateSession: success issues a new token in the same family and revokes the old one", async () => {
  const r = rec();
  const user = { _id: r.user, isActive: true };
  mock.method(RefreshToken, "findOne", async () => r);
  mock.method(User, "findById", async () => user);
  const created = mock.method(RefreshToken, "create", async (doc) => doc);
  const claim = mock.method(RefreshToken, "findOneAndUpdate", async () => r);
  const out = await rotateSession("raw", { ip: "1.1.1.1", headers: {} });
  assert.equal(out.user, user);
  assert.ok(out.refreshToken && out.refreshToken !== "raw");
  assert.equal(created.mock.calls[0].arguments[0].family, "fam-1");
  assert.equal(created.mock.calls[0].arguments[0].tokenHash, hashSecret(out.refreshToken));
  assert.deepEqual(claim.mock.calls[0].arguments[0], { _id: r._id, revokedAt: null });
});

test("rotateSession: losing the concurrent-revoke race discards the new token", async () => {
  const r = rec();
  mock.method(RefreshToken, "findOne", async () => r);
  mock.method(User, "findById", async () => ({ _id: r.user, isActive: true }));
  mock.method(RefreshToken, "create", async (d) => d);
  mock.method(RefreshToken, "findOneAndUpdate", async () => null);
  const del = mock.method(RefreshToken, "deleteOne", async () => ({}));
  await assert.rejects(() => rotateSession("raw", {}), (e) => e.statusCode === 409);
  assert.equal(del.mock.callCount(), 1);
});

test("revokeSession ignores unknown/empty tokens and never throws", async () => {
  mock.method(RefreshToken, "findOne", async () => null);
  await revokeSession(undefined);
  await revokeSession("nope");
});
