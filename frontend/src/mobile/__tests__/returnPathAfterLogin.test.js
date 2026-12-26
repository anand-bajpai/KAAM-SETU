import test from "node:test";
import assert from "node:assert/strict";
import { returnPathAfterLogin } from "../routePaths.js";

const CUSTOMER = "/app";
const WORKER = "/worker/dashboard";

test("a customer who was on the old web dashboard lands on the phone home, not /user/dashboard", () => {
  assert.equal(returnPathAfterLogin({ pathname: "/user/dashboard" }, CUSTOMER), "/app");
});

test("a customer returning to a phone-app page keeps that page", () => {
  assert.equal(returnPathAfterLogin({ pathname: "/app/bookings" }, CUSTOMER), "/app/bookings");
  assert.equal(returnPathAfterLogin({ pathname: "/app/profile/edit" }, CUSTOMER), "/app/profile/edit");
});

test("with no page to return to, the role's home is used", () => {
  assert.equal(returnPathAfterLogin(undefined, CUSTOMER), "/app");
  assert.equal(returnPathAfterLogin(null, WORKER), "/worker/dashboard");
  assert.equal(returnPathAfterLogin({ pathname: "/" }, CUSTOMER), "/app");
  assert.equal(returnPathAfterLogin({ pathname: "/login" }, CUSTOMER), "/app");
  assert.equal(returnPathAfterLogin({ pathname: "/welcome" }, CUSTOMER), "/app");
});

test("a worker's desktop page is not a phone-app page, so the worker goes to their dashboard", () => {
  assert.equal(returnPathAfterLogin({ pathname: "/user/dashboard" }, WORKER), "/worker/dashboard");
});

test("login never returns to an OTP challenge, callback or another role's app", () => {
  for (const pathname of ["/otp", "/register", "/google-callback", "/location-setup", "/staff-login", "/app/../login"]) {
    assert.equal(returnPathAfterLogin({ pathname }, CUSTOMER), CUSTOMER);
  }
  assert.equal(returnPathAfterLogin({ pathname: "/app/book" }, WORKER), WORKER);
  const booking = "/bookings/123456781234567812345678";
  assert.equal(returnPathAfterLogin({ pathname: booking }, CUSTOMER), booking);
  assert.equal(returnPathAfterLogin({ pathname: booking }, WORKER), booking);
});
