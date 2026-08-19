import test from "node:test";
import assert from "node:assert/strict";
import { createSocketAdapterConnections, closeSocketAdapterConnections } from "../redis.js";

async function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

test("createSocketAdapterConnections: REDIS_URL unset -> returns null (single-instance mode, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    const connections = createSocketAdapterConnections();
    assert.equal(connections, null);
  });
});

test("createSocketAdapterConnections: REDIS_URL set -> returns a distinct pub/sub pair", async () => {
  await withEnv({ REDIS_URL: "redis://127.0.0.1:6399" }, async () => {
    const connections = createSocketAdapterConnections();
    try {
      assert.ok(connections);
      assert.ok(connections.pubClient);
      assert.ok(connections.subClient);
      // The subscriber must be a genuinely separate connection from the
      // publisher (per the official adapter's own "duplicate()" guidance)
      // — never the same object, since a subscriber-mode connection can't
      // also run ordinary commands.
      assert.notEqual(connections.pubClient, connections.subClient);
    } finally {
      // Never let a real TCP attempt against 127.0.0.1:6399 (nothing
      // is listening there) keep the test process alive — disconnect()
      // is safe even mid-connect, unlike quit() which needs an open
      // connection.
      connections.pubClient.disconnect();
      connections.subClient.disconnect();
    }
  });
});

test("createSocketAdapterConnections: never throws even when the target Redis is unreachable", async () => {
  await withEnv({ REDIS_URL: "redis://127.0.0.1:6399" }, async () => {
    let connections;
    assert.doesNotThrow(() => {
      connections = createSocketAdapterConnections();
    });
    connections.pubClient.disconnect();
    connections.subClient.disconnect();
  });
});

test("closeSocketAdapterConnections: no-ops safely when passed null (adapter never configured)", async () => {
  await assert.doesNotReject(closeSocketAdapterConnections(null));
  await assert.doesNotReject(closeSocketAdapterConnections(undefined));
});

test("closeSocketAdapterConnections: force-disconnects a pair that was never actually connected, without throwing", async () => {
  await withEnv({ REDIS_URL: "redis://127.0.0.1:6399" }, async () => {
    const connections = createSocketAdapterConnections();
    await assert.doesNotReject(closeSocketAdapterConnections(connections));
  });
});
