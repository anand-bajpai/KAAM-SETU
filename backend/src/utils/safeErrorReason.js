/**
 * Reduce an error to a short reason that is safe to log. Some libraries echo the
 * rejected input in the message (e.g. "Wrong number of segments in token: <value>"),
 * so everything after the first colon is dropped and the length is capped.
 */
export function safeErrorReason(err) {
  const message = typeof err?.message === "string" ? err.message : "";
  return message.split(":")[0].trim().slice(0, 120) || "unknown";
}
