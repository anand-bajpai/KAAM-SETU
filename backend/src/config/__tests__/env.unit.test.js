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
