# Browser checks for the customer UI (Phase 4)

These scripts drive the built frontend in headless Chromium through the real backend. They are
reproduction scripts, not part of CI. The project has no frontend test runner, so these checks
are the only browser evidence for the customer UI.

## Prerequisites (outside the project; not added to package.json)

- A headless Chromium binary. Either set `CHROME_PATH` to one you have, or install
  `@sparticuz/chromium` and `puppeteer-core` in a scratch directory and run from there.
- A MongoDB database for tests, whose name contains `test`, and Redis is optional.
- The backend and frontend built against that backend.

## Steps

```bash
# 1. Backend against a TEST database (never production)
cd backend
export MONGO_TEST_URI="mongodb://127.0.0.1:27017/kaamsetu_test_ui"
export E2E_PASSWORD="<a synthetic password you choose>"
JWT_SECRET="$(openssl rand -hex 32)" NODE_ENV=development PORT=5055 \
  CORS_ORIGIN="http://127.0.0.1:4173" CLIENT_URL="http://127.0.0.1:4173" \
  MONGO_URI="$MONGO_TEST_URI" node server.js &

# 2. Seed synthetic users (drops the TEST database first; the script refuses non-test names)
node docs/audit/e2e/seed-ui.mjs          # run with cwd = backend, so node_modules resolves

# 3. Frontend built against that backend (does not change frontend/.env)
cd ../frontend
VITE_API_BASE_URL=http://127.0.0.1:5055/api/v1 VITE_SOCKET_URL=http://127.0.0.1:5055 npm run build
npx vite preview --port 4173 --strictPort &

# 4. Checks (copy the scripts next to the puppeteer-core install, then run)
export APP_URL=http://127.0.0.1:4173 OUT_DIR=/tmp CHROME_PATH=/path/to/chromium E2E_PASSWORD=...
node ui-home.mjs      # homepage at 1280px and 390px: removed claims absent, real workers shown,
                      # pending workers hidden, no page errors, no horizontal overflow; screenshots
node ui-draft.mjs     # login, type a booking, reload (draft restored), submit (draft cleared)
```

## Notes

- `127.0.0.1` is used for both the frontend and the API, so the refresh cookie is same-site. Using
  `localhost` for one and `127.0.0.1` for the other makes the browser drop the cookie, which looks
  like a session bug but is a local-only artefact.
- `ERR_NAME_NOT_RESOLVED` console messages come from external images or fonts that a sandboxed
  network cannot reach. They are not application errors.

## All scripts (run from the frontend-check directory, with the environment set as above)

| Script | What it checks | Needs |
|---|---|---|
| `seed-ui.mjs` | synthetic workers, pending applicant, customer | backend cwd, `MONGO_TEST_URI`, `E2E_PASSWORD` |
| `ui-home.mjs` | homepage claims, real workers, errors, overflow | `APP_URL`, `OUT_DIR` |
| `ui-draft.mjs` | booking draft restore and clear, booking created | `APP_URL`, `OUT_DIR`, `E2E_PASSWORD` |
| `ui-search-profile.mjs` | search results, empty state, mobile overflow, booking details | `API_URL`, `APP_URL`, `OUT_DIR`, `E2E_PASSWORD`. The public profile check fails on the local stand-in (rating aggregation); the script says so. |
| `ui-booking-cancel.mjs` | cancel from booking details; already-cancelled has no button | as above |
| `mark-completed.mjs` | marks the customer's newest open booking completed (test DB only) | backend cwd, `MONGO_TEST_URI` |
| `ui-review.mjs` | review submit, confirmation, reload, server copy | `BOOKING_ID` (from `mark-completed.mjs`), `OUT_DIR`, `E2E_PASSWORD` |
| `ui-footer.mjs` | footer sign-up removed; contact note present | `APP_URL` |
| `seed-notes.mjs` / `clear-notes.mjs` | synthetic notifications for the customer; clear them | backend cwd, `MONGO_TEST_URI` |
| `ui-notifications.mjs` | notifications: list, mark one read, mark all read, mobile overflow | `APP_URL`, `OUT_DIR`, `E2E_PASSWORD` |
| `ui-notes-empty.mjs` | empty notifications message (run after `clear-notes.mjs`) | `APP_URL`, `E2E_PASSWORD` |

Every script refuses a database name without `test`, and reads its password from `E2E_PASSWORD`. None of them contains a
credential or a sandbox path.
