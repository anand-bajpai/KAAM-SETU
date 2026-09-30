# PHASE 10E-1 — Production Configuration & Environment Readiness

Changes made in this phase (docs/config only — no business logic, no
schema, no deployment):

1. **`.gitignore` added** — was missing entirely. Now ignores
   `.env`/local env files, `node_modules`, logs, coverage, build
   artifacts.

2. **`.env.example` rewritten** — the previous file had every line
   (including variable assignments) commented out, so
   `cp .env.example .env` produced an empty, non-functional file.
   Fixed to real, safe placeholder values, grouped by category, with
   a comment pointing at the source file that actually reads each
   variable. Removed `GOOGLE_MAPS_API_KEY`, which was documented but
   never referenced anywhere in `src/`.

3. **`README.md` rewritten** — the previous README described the
   project as an empty skeleton with "no auth or business routes
   implemented yet," which was badly out of date. Replaced with an
   accurate overview of the current API surface, auth model, payment
   methods, health checks, and production notes.

4. **`package.json`** — added `"engines": { "node": ">=18.18.0" }`.

No changes were made to `server.js`, any file under `src/`, or any
test. `npm test` passes 163/163 before and after this phase.

## Known items flagged, not changed (see full Phase 10E-1 report)

- `connectDB()` (`src/config/db.js`) does not hard-exit in production
  if `MONGO_URI` is unset — it logs a warning and boots without a DB
  connection instead. This is existing, deliberately tested behavior
  (`src/config/__tests__/db.unit.test.js`); changing it would break a
  passing test and was out of scope for "no business logic changes."
  Enforce `MONGO_URI` as a mandatory secret at the hosting/secrets
  level instead.
- `src/models/User.js` declares `email`, `role`, `isActive`, and
  `createdBy` indexes both via field-level `index: true` and a
  duplicate `schema.index()` call, which Mongoose warns about at
  boot. Cosmetic/log-noise only, not fixed here (no schema/index
  changes were made per phase scope) — worth a cleanup pass later.
- No frontend directory exists in this repository yet, so
  `CLIENT_URL`/`FRONTEND_URL`/`CORS_ORIGIN` still point at
  `http://localhost:5173` placeholders until a real frontend is
  deployed.
