import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleAuthUrl,
  decodeJwtPayload,
  nonceMatches,
  parseGoogleFragment,
} from "../googleRedirect.js";

/** Builds an unsigned JWT-shaped token; the client only reads the payload. */
function fakeToken(payload) {
  const enc = (obj) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.signature`;
}

test("the Google URL asks for an ID token with a nonce and the account chooser", () => {
  const url = new URL(
    buildGoogleAuthUrl({ clientId: "abc.apps.googleusercontent.com", redirectUri: "https://app.example/google-callback", nonce: "n1" })
  );
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("response_type"), "id_token");
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.example/google-callback");
  assert.equal(url.searchParams.get("nonce"), "n1");
  assert.equal(url.searchParams.get("prompt"), "select_account");
  assert.match(url.searchParams.get("scope"), /openid/);
});

test("the fragment Google returns is read as a token or an error", () => {
  assert.deepEqual(parseGoogleFragment("#id_token=abc.def.ghi"), { idToken: "abc.def.ghi" });
  assert.deepEqual(parseGoogleFragment("#error=access_denied"), { error: "access_denied" });
  assert.ok(parseGoogleFragment("").error);
  assert.ok(parseGoogleFragment("#state=x").error);
});

test("the nonce check accepts only the nonce this browser sent", () => {
  const token = fakeToken({ sub: "1", nonce: "expected-nonce" });
  assert.equal(nonceMatches(token, "expected-nonce"), true);
  assert.equal(nonceMatches(token, "other-nonce"), false);
  assert.equal(nonceMatches(token, null), false);
  assert.equal(nonceMatches("not-a-jwt", "expected-nonce"), false);
});

test("names with Hindi letters survive the payload decode", () => {
  const payload = decodeJwtPayload(fakeToken({ name: "आनंद कुमार", email: "a@b.com" }));
  assert.equal(payload.name, "आनंद कुमार");
});
