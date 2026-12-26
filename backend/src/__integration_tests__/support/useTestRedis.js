/**
 * Imported FIRST by suites that must exercise the real cache. Points the app's
 * Redis client at REDIS_TEST_URL, and refuses anything that is not a local
 * address, so these suites can never flush or write to a shared Redis.
 */
const testUrl = process.env.REDIS_TEST_URL;
if (testUrl) {
  const host = new URL(testUrl.replace(/^redis(s)?:/, "http:")).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to run cache tests against non-local Redis host "${host}".`);
  }
  process.env.REDIS_URL = testUrl;
} else {
  // The suite skips itself when the dedicated test service isn't supplied.
  delete process.env.REDIS_URL;
}
