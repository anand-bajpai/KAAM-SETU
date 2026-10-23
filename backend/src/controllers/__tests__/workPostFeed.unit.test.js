import test from "node:test";
import assert from "node:assert/strict";
import User from "../../models/User.js";
import WorkPost from "../../models/WorkPost.js";
import { listWorkPostFeed } from "../workPost.controller.js";

/**
 * Customer work feed: controller checks with the database mocked.
 */

const OBJ = (n) => `65f00000000000000000000${n}`;

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const at = (minutesAgo) => new Date(Date.parse("2026-10-23T12:00:00.000Z") - minutesAgo * 60_000);

function post(workerId, minutesAgo, n) {
  return {
    _id: OBJ(n),
    worker: workerId,
    booking: OBJ(n + 50),
    category: "ac-repair",
    city: "SITAPUR",
    caption: `Job ${n}`,
    status: "approved",
    rejectionReason: "",
    createdAt: at(minutesAgo),
    media: [{ kind: "image", url: `https://cdn.example/${n}.jpg`, publicId: `p${n}` }],
  };
}

function worker(n, extra = {}) {
  return {
    _id: OBJ(n),
    name: `Worker ${n}`,
    workerProfile: { city: "SITAPUR", categories: ["ac-repair"], rating: 4.5, completedJobs: 12, ...extra },
  };
}

/** Stubs WorkPost.find(...).sort().limit().lean() and records the query it was given. */
function stubPosts(t, rows) {
  const seen = {};
  t.mock.method(WorkPost, "find", (filter) => {
    seen.filter = filter;
    return {
      sort: () => ({
        limit: (n) => {
          seen.limit = n;
          return { lean: async () => rows.slice(0, n) };
        },
      }),
    };
  });
  return seen;
}

/** Stubs User.find(...).select().lean() and records the query it was given. */
function stubWorkers(t, workers) {
  const seen = {};
  t.mock.method(User, "find", (filter) => {
    seen.filter = filter;
    return { select: () => ({ lean: async () => workers }) };
  });
  return seen;
}

const run = (req) => {
  const res = mockRes();
  return listWorkPostFeed({ query: {}, ...req }, res, (err) => {
    throw err;
  }).then(() => res);
};

test("the feed only shows posts of workers who are still approved and active", async (t) => {
  const rows = [post(OBJ(1), 5, 1), post(OBJ(2), 10, 2)];
  stubPosts(t, rows);
  const users = stubWorkers(t, [worker(1)]);

  const res = await run({});

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.posts.length, 1);
  assert.equal(res.body.posts[0]._id, OBJ(1));
  assert.equal(users.filter["workerProfile.verificationStatus"], "approved");
  assert.equal(users.filter.isActive, true);
  assert.equal(res.body.nextCursor, null);
});

test("each feed post carries the worker's public details and never the booking", async (t) => {
  stubPosts(t, [post(OBJ(1), 5, 1)]);
  stubWorkers(t, [worker(1)]);

  const res = await run({});
  const [item] = res.body.posts;

  assert.equal(item.city, "SITAPUR");
  assert.equal(item.category, "ac-repair");
  assert.deepEqual(item.worker, {
    _id: OBJ(1),
    name: "Worker 1",
    city: "SITAPUR",
    categories: ["ac-repair"],
    rating: 4.5,
    completedJobs: 12,
  });
  assert.equal("booking" in item, false);
  assert.equal(typeof item.worker, "object", "worker is the public summary, not the raw id");
});

test("a full page returns a cursor that points at its last post, and `before` narrows the next page", async (t) => {
  const rows = [post(OBJ(1), 1, 1), post(OBJ(1), 2, 2), post(OBJ(1), 3, 3)];
  const posts = stubPosts(t, rows);
  stubWorkers(t, [worker(1)]);

  const first = await run({ query: { limit: "2" } });

  assert.equal(posts.limit, 3, "asks for one extra row to detect another page");
  assert.equal(first.body.posts.length, 2);
  assert.equal(first.body.nextCursor, at(2).toISOString());

  const cursor = first.body.nextCursor;
  await run({ query: { limit: "2", before: cursor } });
  assert.deepEqual(posts.filter.createdAt, { $lt: new Date(cursor) });
});

test("a city filter is an exact, case-insensitive match and treats its text literally", async (t) => {
  const posts = stubPosts(t, []);
  stubWorkers(t, []);

  await run({ query: { city: "sitapur (x)" } });

  assert.ok(posts.filter.city instanceof RegExp);
  assert.equal(posts.filter.city.test("Sitapur (x)"), true);
  assert.equal(posts.filter.city.test("SITAPURX"), false, "the match is anchored");
  assert.equal(posts.filter.city.test("Sitapur x"), false, "brackets are not regex syntax");
});

test("an invalid `before` is ignored and the limit is kept within bounds", async (t) => {
  const posts = stubPosts(t, []);
  stubWorkers(t, []);

  const res = await run({ query: { before: "not-a-date", limit: "500" } });

  assert.equal(res.statusCode, 200);
  assert.equal(posts.filter.createdAt, undefined);
  assert.equal(posts.limit, 21, "at most 20 posts per page, plus one probe row");
});

test("an empty feed is a normal answer, not an error", async (t) => {
  stubPosts(t, []);
  stubWorkers(t, []);

  const res = await run({});

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { success: true, posts: [], nextCursor: null });
});
