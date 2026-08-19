import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { handleConnection, authenticateSocket } from "../index.js";

function withEnv(vars, fn) {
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
    return fn();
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

function captureConsole(fn) {
  const calls = { log: [], error: [] };
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => calls.log.push(args);
  console.error = (...args) => calls.error.push(args);
  try {
    fn();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  return calls;
}

/**
 * Fake socket: EventEmitter (so socket.on("disconnect"/"error", ...)
 * behaves like a real socket.io Socket) plus the small surface
 * handleConnection()/joinRoomsForUser() actually touch (join, id, user).
 */
function fakeSocket(user) {
  const socket = new EventEmitter();
  socket.id = "socket-abc-123";
  socket.user = user;
  socket.join = () => {};
  return socket;
}

function fakeUser(overrides = {}) {
  return {
    _id: { toString: () => "user-1" },
    role: "worker",
    adminProfile: undefined,
    ...overrides,
  };
}

test("handleConnection: logs connection with userId/role/socketId, never the auth token", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const socket = fakeSocket(fakeUser());
    // A real socket carries the raw JWT on handshake — handleConnection
    // must never read/log it even if present.
    socket.handshake = { auth: { token: "super-secret-jwt-value" } };

    const calls = captureConsole(() => handleConnection(socket));

    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.message, "Socket.IO connected");
    assert.equal(parsed.userId, "user-1");
    assert.equal(parsed.role, "worker");
    assert.equal(parsed.socketId, "socket-abc-123");
    assert.doesNotMatch(JSON.stringify(parsed), /super-secret-jwt-value/);
  });
});

test("handleConnection: 'disconnect' log never includes the token", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const socket = fakeSocket(fakeUser());
    socket.handshake = { auth: { token: "super-secret-jwt-value" } };
    handleConnection(socket);

    const calls = captureConsole(() => socket.emit("disconnect", "client namespace disconnect"));

    assert.equal(calls.log.length, 1);
    const parsed = JSON.parse(calls.log[0][0]);
    assert.equal(parsed.message, "Socket.IO disconnected");
    assert.equal(parsed.reason, "client namespace disconnect");
    assert.doesNotMatch(JSON.stringify(parsed), /super-secret-jwt-value/);
  });
});

test("handleConnection: 'error' log carries only the error message, never the token or the raw error object", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const socket = fakeSocket(fakeUser());
    socket.handshake = { auth: { token: "super-secret-jwt-value" } };
    handleConnection(socket);

    const weirdError = Object.assign(new Error("transport close"), { token: "super-secret-jwt-value" });
    const calls = captureConsole(() => socket.emit("error", weirdError));

    assert.equal(calls.error.length, 1);
    const parsed = JSON.parse(calls.error[0][0]);
    assert.equal(parsed.message, "Socket.IO socket error");
    assert.equal(parsed.error, "transport close");
    assert.doesNotMatch(JSON.stringify(parsed), /super-secret-jwt-value/);
  });
});

test("handleConnection: a room-join failure is logged and does not throw / crash the connection", () => {
  withEnv({ LOG_LEVEL: "info", NODE_ENV: "production" }, () => {
    const user = fakeUser({ role: "admin", adminProfile: { managedCities: ["Pune"] } });
    const socket = fakeSocket(user);
    socket.join = () => {
      throw new Error("join blew up");
    };

    let threw = false;
    const calls = captureConsole(() => {
      try {
        handleConnection(socket);
      } catch {
        threw = true;
      }
    });

    assert.equal(threw, false);
    const errorLine = calls.error.map((c) => JSON.parse(c[0])).find((l) => l.message === "Socket.IO room join error");
    assert.ok(errorLine);
    assert.equal(errorLine.error, "join blew up");
  });
});

test("authenticateSocket: rejects with a generic error when JWT_SECRET is unset, and never echoes the token", async () => {
  await withEnv({ JWT_SECRET: undefined, LOG_LEVEL: "info", NODE_ENV: "production" }, async () => {
    const socket = { handshake: { auth: { token: "some-client-token" }, headers: {} } };
    let forwardedError = null;

    const calls = captureConsole(() => {});
    await new Promise((resolve) => {
      captureConsole(() => {
        authenticateSocket(socket, (err) => {
          forwardedError = err;
          resolve();
        });
      });
    });

    assert.ok(forwardedError instanceof Error);
    assert.equal(forwardedError.message, "Server misconfiguration");
    assert.doesNotMatch(forwardedError.message, /some-client-token/);
    void calls;
  });
});

test("authenticateSocket: rejects immediately with no token, without touching the DB", async () => {
  const socket = { handshake: { auth: {}, headers: {} } };
  let forwardedError = null;

  await new Promise((resolve) => {
    authenticateSocket(socket, (err) => {
      forwardedError = err;
      resolve();
    });
  });

  assert.ok(forwardedError instanceof Error);
  assert.match(forwardedError.message, /no token provided/);
});
