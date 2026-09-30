# PHASE 10E-2 — FINAL BLOCKER FIX: MongoDB required in production

## Files changed

1. **`src/config/env.js`**
2. **`server.js`**
3. **`src/config/db.js`** (comment-only — behavior unchanged)
4. **`.env.example`** (comment-only)
5. **`src/config/__tests__/env.unit.test.js`** (new tests added)

## Behavior before

- `NODE_ENV=production` + `MONGO_URI` unset →
  `connectDB()` logged `"MONGO_URI is not set — skipping database
  connection..."` at `warn` level and returned. `server.js` then went
  on to call `httpServer.listen(...)` and started accepting HTTP
  traffic with no working database underneath it.
- `NODE_ENV=development`/unset + `MONGO_URI` unset → same warn, same
  continue-without-DB. (Unchanged — see "Behavior after".)

## Behavior after

- **`NODE_ENV=production` + `MONGO_URI` unset** → the process now
  exits **before the Express app is even constructed** (same boot
  point as the existing `assertSecurityEnv()`/`JWT_SECRET` check):
  ```
  [Database] MONGO_URI is required in production. Refusing to start.
  ```
  Exit code `1`. No URI, username, password, or other credential is
  ever included in this message — it's a static string.
- **`NODE_ENV=development`/unset + `MONGO_URI` unset** → **unchanged**.
  `assertDatabaseEnv()` is a no-op on this path; `connectDB()` still
  logs its existing warn and boots without a database connection,
  exactly as before this fix.
- **`NODE_ENV=production` + `MONGO_URI` set** → `assertDatabaseEnv()`
  is a no-op (presence check only); boot proceeds to
  `connectDB()`, which attempts the real connection as before.

## How it was implemented

- Added `assertDatabaseEnv()` to `src/config/env.js`, right alongside
  the existing `assertSecurityEnv()` — same file, same pattern
  (production: `console.error` + `process.exit(1)`; dev: no-op, since
  `connectDB()` already owns the dev-mode warning). This keeps
  startup-blocking env validation in exactly one place, per
  instructions — `config/db.js` does not independently decide to exit
  the process.
- `server.js` calls `assertDatabaseEnv()` immediately after the
  existing `assertSecurityEnv()` call, before the Express `app` is
  constructed and before `httpServer.listen(...)` — so a production
  deployment refuses to start, and never accepts a single HTTP
  request, if `MONGO_URI` is missing.
- `src/config/db.js#connectDB()` itself is **unchanged** in behavior:
  its warn-and-continue branch is still there, now reachable only in
  development/test (or if `connectDB()` is ever called directly
  outside the normal `server.js` boot sequence, e.g. from a future
  script) — updated only its comment to explain why.

## Tests added (`src/config/__tests__/env.unit.test.js`)

Uses the same `spawnSync`-based approach as the existing
`assertSecurityEnv` tests (necessary since `assertDatabaseEnv()`
calls `process.exit(1)` on the failure path — a real child process is
the only reliable way to observe that without mocking `process.exit`
and losing the guarantee that execution actually stops).

1. `production + missing MONGO_URI` → exits(1), stderr matches
   `"MONGO_URI is required in production"`, stdout never reaches
   `console.log('SURVIVED')`.
2. `production + missing MONGO_URI` → neither stdout nor stderr ever
   contains a `mongodb://`/`mongodb+srv://`-shaped string.
3. `production + a valid-looking MONGO_URI` → exits(0), boots
   normally, and the URI's embedded fake credentials never appear in
   output either.
4. `development + missing MONGO_URI` → exits(0), boots normally
   (unchanged behavior).
5. `NODE_ENV=test + missing MONGO_URI` → exits(0), boots normally
   (confirms the test environment — where `npm test` itself runs —
   is unaffected).

No real MongoDB credentials are used anywhere in these tests (fake
placeholder values only, e.g. `produser`/`prodpass`).

The existing `db.unit.test.js` test — `"connectDB: with no MONGO_URI,
logs a safe warn ... and never throws"` (which calls `connectDB()`
directly, bypassing `server.js`'s new gate) — was left unmodified and
still passes, since `connectDB()`'s own behavior didn't change.

## Regression

`npm test`: **174/174 passing** (169 before this fix + 5 new).

No changes were made to payment logic, cash payments, Razorpay,
webhooks, commission, settlement, Socket.IO, authentication, RBAC, or
AuditLog.

## Not done (out of scope / explicitly excluded)

No Cloudinary upload routes implemented. No deployment. Phase 10E-3
not started.
