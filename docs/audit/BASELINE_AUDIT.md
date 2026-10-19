# KaamSetu — Baseline Audit (Phase 1)

Scope: the project in this working tree. It is the uploaded repository at `HEAD` (`c018c0d`) plus the
uncommitted changes from Phases 16–19 (27 paths). Nothing in this document is taken from the README or
from any earlier report without being re-run here.

Environment: Linux container, Node 22.22.2, npm 10. Local MongoDB-compatible stand-in (FerretDB v1.24.2 on
PostgreSQL 16) and Redis 7. No Razorpay, SMTP, Cloudinary, or Google credentials were available, and no
production system was touched.

## 1. Repository inventory

| Area | Count / fact | Evidence |
|---|---|---|
| Backend source files (non-test) | 111 | `find backend/src` |
| Backend test files | 51 | unit: `src/**/__tests__`, integration: `src/__integration_tests__` |
| Frontend source files (`.js`/`.jsx`) | 126 | `find frontend/src` |
| Frontend test files | **0** | no test runner in `frontend/package.json` (scripts: `dev`, `build`, `preview`, `lint`) |
| CI jobs | 2: backend unit tests, frontend build | `.github/workflows/ci.yml` |
| Frontend lint in CI | **not run** | `ci.yml` |
| Integration tests in CI | **not run** (need MongoDB and Redis services) | `ci.yml` |

## 2. Commands and results

All results below were produced in this phase, not copied from earlier reports.

| # | Command | Result |
|---|---|---|
| 1 | `cd backend && npm test` (clean env, `NODE_ENV=test`) | **377 / 377 pass**, 0 fail, 0 skipped |
| 2 | `cd backend && REDIS_URL=… REDIS_TEST_URL=… MONGO_TEST_URI=… npm run test:integration` | **89 tests: 88 pass, 0 fail, 1 skipped.** The skip is the parallel OTP burst, which needs a real MongoDB (`MONGO_CONCURRENCY_TESTS=1`). |
| 3 | `cd frontend && npm run lint` | **0 errors, 18 warnings** (`eslint src`) |
| 4 | `cd frontend && npm run build` | **Passes**, built in 11.01 s |
| 5 | Backend startup, production, no secret in any source | **Refuses to start, exit 1**, message `[Security] JWT_SECRET is not set…` |
| 6 | Backend startup, development, explicit test env | **Starts.** `/health` → `ok`; `/api/v1/health/ready` → 200 with `database: connected`; unknown route → 404 |
| 7 | `npm run verify:socketio-multi-instance` (earlier this project cycle, Redis present) | `ALL CHECKS PASSED` |
| 8 | `npm run verify:authenticated-multi-instance` | **Not verified.** Exits 1 with `timeout waiting for booking:new` after both instances log `MongoDB disconnected`. Cause not established (the local stand-in is the likely suspect). |

Test-count context: the earlier figure for the original upload at `HEAD` was 371 unit tests. The 6 additional
tests in the working tree are the `applyCityScope` tests from Phase 16.

### Startup-check note (process)

The first production check passed for the wrong reason. `server.js` loads `backend/.env` through
`dotenv/config`, which supplied `JWT_SECRET`, so nothing was refused. The real check sets
`DOTENV_CONFIG_PATH=/nonexistent/.env` to disable file loading. This is recorded so that future checks do
not repeat it.

## 3. Dependency vulnerabilities (`npm audit --omit=dev`)

Backend: **11 vulnerabilities — 1 critical, 4 high, 6 moderate.** Frontend: **1 high** (axios).

| Severity | Package | Direct? | Advisory | Fix |
|---|---|---|---|---|
| critical | proxy-addr | no (via express) | IP spoofing via IPv4-mapped IPv6 trust subnet (GHSA-jqcg-44mw-7w3h) | non-breaking (npm reports a fix) |
| high | nodemailer 6.10.1 | **yes** | Interpretation conflict; SMTP command injection via `envelope.size` (GHSA-mm7p-fcc7-pg87, GHSA-c7w3-x93f-qmm8) | **major upgrade to 10.1.1 — breaking; needs compatibility check** |
| high | multer 2.2.0 | **yes** | DoS via crafted multipart field names and aborted uploads (GHSA-wc9g-mqfw-jrwm, GHSA-qfvm-cv95-jqjf) | non-breaking |
| high | engine.io (via socket.io 4.8.3) | no | Protocol revision mismatch DoS (GHSA-2gc4-cqfq-p2gv) | non-breaking (npm reports a fix) |
| high | axios (backend, transitive) | no | prototype-pollution gadgets (GHSA-vh66-26gq-q6x8, GHSA-9…) | non-breaking |
| high | axios (frontend) | **yes** | same advisories | non-breaking |
| moderate | morgan 1.11.0 | **yes** | log forging / injection via unescaped characters (GHSA-jxfw-x594-9x9m, GHSA-9f6g-j8ch-79g4) | non-breaking |
| moderate | express 4.22.2 | **yes** | (see `npm audit`) | non-breaking |
| moderate | body-parser, qs, uuid, gaxios | no | (see `npm audit`) | non-breaking |

Remediation was **not applied in this phase.** The request says to check compatibility before upgrading,
and the non-breaking fixes change the lockfile and need the full test run afterwards. They are the first
items in the remediation plan (`SECURITY_REMEDIATION.md`, to be produced in Phase 3).

## 4. Findings from the baseline

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| B-1 | P1 | 1 critical and 4 high dependency advisories in production code; 1 is breaking to fix (nodemailer) | §3 |
| B-2 | P1 | Access tokens are not revoked by password reset, password change, or logout-all; JWT lifetime is 7 days in `render.yaml` | Phase 17 P1-1 |
| B-3 | P1 | No account lockout after repeated failed logins (per-IP limiter only) | Phase 17 P1-2 |
| B-4 | P1 | Admin booking detail does not require `manage_bookings` (city check only) | `booking.controller.js` `getBookingById`; Phase 19 R1 |
| B-5 | P1 | Webhook captured amount is not compared with the stored amount (defence in depth; Razorpay binds amount to order) | Phase 17 P2-5 / F10 |
| B-6 | P1 | Refunds are not implemented. `PAYMENT_REFUNDED` is "NOT YET WIRED — no refund endpoint exists yet" | `constants/auditActions.js:92-99` |
| B-7 | P2 | Frontend has no automated tests and CI does not run lint or integration tests | §1 |
| B-8 | P2 | Booking draft is not persisted across login or registration | `frontend/src/components/dashboard/BookingCreateForm.jsx` keeps React state only; `grep` for draft persistence finds none |
| B-9 | P2 | Quotes and customer quote approval are not implemented | `grep -i quote backend/src` matches only `utils/csv.js` (CSV escaping) |
| B-10 | P2 | Admin alerts are not implemented (no backend route, service, or UI) | `grep -i alert backend/src` returns nothing |
| B-11 | P2 | Audit logs have a read API (`/admin/audit-logs`) but no frontend page | `routes/adminAuditLog.routes.js`; no matching frontend file |
| B-12 | P2 | Homepage shows claims the code cannot support (background verification, hard-coded statistics, cost estimate) | Phase 17 P1-3 |
| B-13 | P3 | Shutdown during startup waits the full 10 s timeout before forcing exit | `[Server] SIGTERM received` followed by `Graceful shutdown timed out` in the boot log |
| B-14 | P3 | The README and `.gitignore` refer to `.env.example`, which is absent at HEAD | repo root |
| B-15 | P3 | Frontend lint: 18 warnings, including unused `eslint-disable` directives | `npm run lint` output |

Earlier findings that remain open and are not repeated here in full: Phase 16 F9 (access-token lifetime),
F11 (duplicate cash and verify notifications), F12 (reset-token race), F13 (registration enumeration),
F14 (admin cancel does not notify the customer), F15 (payout cancel release), and P2-3 (complaints allowed for
any booking status). Each is listed with its file and function in
`docs/phases/PHASE_17_DEEP_SECURITY_ARCHITECTURE_AUDIT.md`.

## 5. Credential handling

- `backend/.env` and `frontend/.env` are present in the working tree (they are excluded from every
  archive produced in this project). They are not tracked by Git.
- The Atlas credential exposure documented in Phase 17 (P0-2) and the operator checklist are unchanged.
  Nothing in this phase printed, copied, or modified any credential value.

## 6. Limits of this baseline

- No browser was available, so responsive layout, visual quality, and keyboard behaviour are not verified.
- No real MongoDB replica set was available. Concurrency properties are verified only as far as the local
  stand-in's behaviour allows.
- No live Razorpay, SMTP, Cloudinary, or Google sign-in was exercised.
- The authenticated Socket.IO verifier did not pass (§2, row 8).
