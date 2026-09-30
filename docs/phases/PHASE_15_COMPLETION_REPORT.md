# PHASE 15 — Completion pass (repo cleanup, bug fixes, missing pages)

## Bugs fixed

1. **`backend/.env.example` was missing** from the 14F snapshot (README and render.yaml both
   reference it). Restored and extended with every variable the code reads
   (`FRONTEND_URL`, `OTP_*`, `PASSWORD_RESET_EXPIRES_MINUTES`, `LOG_REQUESTS`, `SUPER_ADMIN_*`).
2. **Password-reset emails would link to `localhost` in production.** `auth.controller.js` read
   `FRONTEND_URL`, but `.env.example` / `render.yaml` only documented `CLIENT_URL`. It now uses
   `FRONTEND_URL || CLIENT_URL || http://localhost:5173` (trailing slash stripped);
   `FRONTEND_URL` added to `render.yaml`.
3. **Frontend ignored `VITE_API_BASE_URL`.** `api.js` read `VITE_API_URL` while `.env.example`,
   README and `socketService.js` used `VITE_API_BASE_URL`, so a deployed frontend would call
   `localhost`. `api.js`/`socketService.js` now accept `VITE_API_BASE_URL` (documented) with
   `VITE_API_URL` as a legacy alias.
4. Profile-photo upload used the 10 s default timeout; raised to 60 s (API default 15 s).
5. `GET /bookings/:id` could throw a 500 if a populated user/worker had been deleted; now
   uses optional chaining and returns 404.
6. `npm run lint` was broken (ESLint 9 without flat config, deprecated `--ext`). Added
   `frontend/eslint.config.js`, fixed the script.
7. Footer legal/support links were dead `#` anchors; they now point at real pages.
   Links with no destination (Careers, Press, Blog, Safety) were removed.

## Added

- Pages: `/notifications`, `/bookings/:bookingId` (customer/worker detail), `/workers/:workerId`
  (public profile), `/about`, `/contact`, `/terms`, `/privacy`, `/refund-policy`,
  `/worker-agreement`, and a `*` 404 page.
- Links to the new pages from the profile menu, booking lists, recent-booking card, worker
  search profile panel and footer.
- Route-level code splitting (`React.lazy` + `Suspense`) — addresses the >500 kB chunk warning.
- `frontend/.npmrc` (`legacy-peer-deps=true`) so plain `npm install`/`npm ci` works.
- `.github/workflows/ci.yml` — backend unit tests + frontend build on every push/PR.
- Root and frontend READMEs rewritten (the old ones said dashboards/auth did not exist).
- All older phase reports restored (they were dropped from the 14F zip) and moved with the
  14x reports into `docs/phases/`.

## Verification performed in this session

The sandbox has **no network access**, so `npm install`, `vite build` and the full backend
test suite could **not** be run. Performed instead:

| Check | Result |
|---|---|
| `node --check` on every backend `.js`/`.mjs` | PASS |
| JSX/JS syntax parse of every frontend file (TypeScript transpiler) | PASS, 0 errors |
| All relative imports resolve (backend + frontend) | PASS, 0 unresolved |
| Every named/default/namespace import matches a real export (frontend) | PASS, 0 problems |
| Every frontend API call matches a backend route | PASS (all service + component calls) |
| `package-lock.json` in sync with `package.json` (backend, frontend) | PASS |
| Dependency-free backend tests (logger, phone, tokens, env, trustProxy: 52 tests) | PASS |
| Remaining backend tests (need `npm install`) | NOT RUN here — last recorded 317/317 in Phase 14F |
| `vite build` | NOT RUN here — run `npm run build` (CI does it) |
| Secrets scan | Clean (only test fixtures / placeholders) |

## Still requires live infrastructure (unchanged from 14A–14F)

MongoDB E2E of booking → payment → commission → settlement → review, Razorpay test mode,
real SMTP delivery, Cloudinary upload, multi-instance Socket.IO with auth. SMS/phone OTP
and the advertised AI features (cost estimation, voice search) are not implemented.
