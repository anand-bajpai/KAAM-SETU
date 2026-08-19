import test from "node:test";
import assert from "node:assert/strict";
import { processNotificationJob, createNotificationWorker, closeNotificationWorker } from "../notification.worker.js";

/**
 * ============================================================
 * NOTIFICATION WORKER — PHASE 13B-2A
 * ============================================================
 * Exercises processNotificationJob() directly — the same function
 * BullMQ's Worker calls for a real job AND queueService.js calls for
 * its inline fallback. No real Redis/BullMQ Worker or real Socket.IO
 * server is started in this file (see createNotificationWorker()'s "no
 * REDIS_URL" test below, mirroring workers/__tests__/email.worker.unit.test.js).
 *
 * The Socket.IO instance is injected via processNotificationJob()'s
 * second (test-only) parameter rather than mocked through
 * sockets/index.js#getIO() directly — see notification.worker.js's own
 * doc comment for why a live named-function-export isn't mockable the
 * same way email.worker.js's default-exported object is.
 * ============================================================
 */

function fakeIo() {
  const emitted = [];
  return {
    emitted,
    to(room) {
      return {
        emit(event, payload) {
          emitted.push({ room, event, payload });
        },
      };
    },
  };
}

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
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(original)) {
        if (original[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = original[key];
        }
      }
    });
}

test("processNotificationJob: job missing room/event is skipped, never throws", async () => {
  const io = fakeIo();
  const result = await processNotificationJob({ id: "j1", name: "booking:accepted", data: {} }, io);

  assert.deepEqual(result, { skipped: true, reason: "invalid_job" });
  assert.equal(io.emitted.length, 0);
});

test("processNotificationJob: Socket.IO not ready (no io instance) -> skipped, notification stays DB-only", async () => {
  const result = await processNotificationJob(
    {
      id: "j2",
      name: "booking:accepted",
      data: { room: "user:abc123", event: "booking:accepted", payload: { notificationId: "n1" } },
    },
    null
  );

  assert.deepEqual(result, { skipped: true, reason: "no_io" });
});

test("processNotificationJob: success — emits to the exact room/event/payload from the job", async () => {
  const io = fakeIo();
  const payload = {
    notificationId: "n2",
    type: "booking_accepted",
    title: "Booking accepted",
    message: "Your booking was accepted",
    isRead: false,
    createdAt: new Date().toISOString(),
  };

  const result = await processNotificationJob(
    {
      id: "j3",
      name: "booking:accepted",
      data: { room: "user:worker9", event: "booking:accepted", payload },
    },
    io
  );

  assert.deepEqual(result, { emitted: true });
  assert.equal(io.emitted.length, 1);
  assert.equal(io.emitted[0].room, "user:worker9");
  assert.equal(io.emitted[0].event, "booking:accepted");
  assert.deepEqual(io.emitted[0].payload, payload);
});

test("processNotificationJob: emit throwing is caught and treated as non-fatal (notification already persisted)", async () => {
  const io = {
    to() {
      return {
        emit() {
          throw new Error("socket transport error");
        },
      };
    },
  };

  const result = await processNotificationJob(
    {
      id: "j4",
      name: "worker:approved",
      data: { room: "worker:w1", event: "worker:approved", payload: { notificationId: "n4" } },
    },
    io
  );

  assert.deepEqual(result, { skipped: true, reason: "emit_failed" });
});

test("createNotificationWorker: REDIS_URL unset -> returns null (worker disabled, never throws)", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeNotificationWorker();
    const worker = createNotificationWorker();
    assert.equal(worker, null);
  });
});

test("closeNotificationWorker: no-ops safely when the worker was never created", async () => {
  await withEnv({ REDIS_URL: undefined }, async () => {
    await closeNotificationWorker();
    await assert.doesNotReject(closeNotificationWorker());
  });
});
