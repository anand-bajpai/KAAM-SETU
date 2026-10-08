/**
 * ============================================================
 * TRUST PROXY RESOLUTION — PHASE 10D-2 verification pass
 * ============================================================
 * Pulled out of server.js as a small pure function purely so it can
 * be unit-tested directly (server.js itself boots a real HTTP
 * server/DB connection at import time, which makes it unsuitable to
 * import from a unit test). See server.js for the full rationale on
 * why this project doesn't hardcode `app.set("trust proxy", true)`.
 *
 * Returns the value that should be passed to `app.set("trust proxy",
 * ...)`, or `undefined` if TRUST_PROXY isn't set (meaning: don't call
 * app.set at all, leave Express's own default of `false` in place —
 * the safe baseline).
 */
export function resolveTrustProxy(rawValue) {
  if (rawValue === undefined) return undefined;
  // `TRUST_PROXY=` (empty, as in .env.example) means "not set" — passing an
  // empty string to Express crashes at boot with "invalid IP address".
  if (typeof rawValue === "string" && rawValue.trim() === "") return undefined;
  if (typeof rawValue === "string") rawValue = rawValue.trim();
  if (rawValue === "true") return true;
  if (rawValue === "false") return false;
  if (/^\d+$/.test(rawValue)) return parseInt(rawValue, 10);
  // Anything else (a CIDR/IP list, "loopback", etc.) is passed through
  // as-is — Express/the `proxy-addr` package understands those
  // natively; validating every possible form here would just
  // reimplement that package badly.
  return rawValue;
}

export default resolveTrustProxy;
