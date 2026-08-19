import test from "node:test";
import assert from "node:assert/strict";

/**
 * Tests src/config/env.js#assertSecurityEnv in isolation. Since the
 * module calls process.exit(1) on a hard failure, each production
 * scenario runs in a genuinely separate child process (spawnSync)
 * rather than mocking process.exit in-process — mocking it would let
 * execution continue past the intended hard stop and give a false
 * sense of safety about what actually happens on `node server.js`.
 *
 * Run with: npm test (see package.json)
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envModulePath = path.join(__dirname, "..", "env.js");

function runAssertSecurityEnv(env) {
  return spawnSync(
    process.execPath,
    ["-e", `import('${envModulePath.replace(/\\/g, "\\\\")}').then(m => { m.assertSecurityEnv(); console.log('SURVIVED'); })`],
    { env: { ...process.env, ...env }, encoding: "utf8" }
  );
}

test("assertSecurityEnv: production + missing JWT_SECRET exits(1) and never boots", () => {
  const result = runAssertSecurityEnv({ NODE_ENV: "production", JWT_SECRET: "" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SURVIVED/);
  assert.match(result.stderr, /JWT_SECRET is not set/);
});

test("assertSecurityEnv: production + known placeholder secret exits(1)", () => {
  const result = runAssertSecurityEnv({ NODE_ENV: "production", JWT_SECRET: "changeme" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SURVIVED/);
});

test("assertSecurityEnv: production + short secret exits(1)", () => {
  const result = runAssertSecurityEnv({ NODE_ENV: "production", JWT_SECRET: "tooshort" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SURVIVED/);
});

test("assertSecurityEnv: production + a proper long random secret boots normally", () => {
  const result = runAssertSecurityEnv({
    NODE_ENV: "production",
    JWT_SECRET: "a".repeat(48),
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SURVIVED/);
});

test("assertSecurityEnv: development + missing JWT_SECRET only warns, still boots", () => {
  const result = runAssertSecurityEnv({ NODE_ENV: "development", JWT_SECRET: "" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SURVIVED/);
  assert.match(result.stderr, /JWT_SECRET is not set/);
});

test("assertSecurityEnv: development + a proper secret produces no warnings", () => {
  const result = runAssertSecurityEnv({
    NODE_ENV: "development",
    JWT_SECRET: "b".repeat(48),
  });
  assert.equal(result.status, 0);
  assert.equal(result.stderr.trim(), "");
});

// ============================================================
// assertDatabaseEnv — PHASE 10E-2
// ============================================================
// Same spawnSync-based approach as assertSecurityEnv above, and for
// the same reason: assertDatabaseEnv() calls process.exit(1) on the
// production+missing-URI path, which must be observed as a genuinely
// separate process exiting — not mocked out in-process.

function runAssertDatabaseEnv(env) {
  return spawnSync(
    process.execPath,
    ["-e", `import('${envModulePath.replace(/\\/g, "\\\\")}').then(m => { m.assertDatabaseEnv(); console.log('SURVIVED'); })`],
    { env: { ...process.env, ...env }, encoding: "utf8" }
  );
}

test("assertDatabaseEnv: production + missing MONGO_URI exits(1) and never boots", () => {
  const result = runAssertDatabaseEnv({ NODE_ENV: "production", MONGO_URI: "" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout, /SURVIVED/);
  assert.match(result.stderr, /MONGO_URI is required in production/);
});

test("assertDatabaseEnv: production + missing MONGO_URI never logs a URI, username, or password", () => {
  // No real MONGO_URI is ever set in this test — asserting the negative
  // (no connection-string-shaped substring appears anywhere in the
  // process's own output) so a future regression that starts
  // interpolating process.env.MONGO_URI into the message would be
  // caught even without a "real" credential to search for.
  const result = runAssertDatabaseEnv({ NODE_ENV: "production", MONGO_URI: "" });
  assert.doesNotMatch(result.stderr, /mongodb(\+srv)?:\/\//i);
  assert.doesNotMatch(result.stdout, /mongodb(\+srv)?:\/\//i);
});

test("assertDatabaseEnv: production + a valid-looking MONGO_URI boots normally (does not exit)", () => {
  const result = runAssertDatabaseEnv({
    NODE_ENV: "production",
    MONGO_URI: "mongodb+srv://produser:prodpass@cluster0.example.mongodb.net/kaamsetu",
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SURVIVED/);
  // The function only validates presence, never logs the value itself
  // on the success path either.
  assert.doesNotMatch(result.stderr, /produser|prodpass/);
});

test("assertDatabaseEnv: development + missing MONGO_URI does not exit (connectDB() itself warns — see db.unit.test.js)", () => {
  const result = runAssertDatabaseEnv({ NODE_ENV: "development", MONGO_URI: "" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SURVIVED/);
});

test("assertDatabaseEnv: test env (NODE_ENV unset/'test') + missing MONGO_URI does not exit", () => {
  const result = runAssertDatabaseEnv({ NODE_ENV: "test", MONGO_URI: "" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /SURVIVED/);
});
