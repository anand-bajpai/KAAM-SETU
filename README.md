# KaamSetu

**Har Kaam Ke Liye, Sahi Insaan Se Jude.**

A marketplace that connects customers with verified electricians, plumbers, carpenters,
painters, AC technicians and cleaners. It covers booking, payments (cash and Razorpay),
commission and worker earnings, reviews, complaints and admin tools.

## Repository layout

```
KaamSetu/
├── frontend/          React 19 + Vite + Tailwind (web app and the phone-first mobile UI)
├── backend/           Express + MongoDB (Mongoose) API, Socket.IO, optional Redis/BullMQ
├── android/           Capacitor Android shell (wraps frontend/dist)
├── capacitor.config.json
├── render.yaml        Render blueprint for the backend (rootDir: backend)
├── .github/workflows/ci.yml
└── docs/              Build history: phase reports, audits, test plans
```

Stack: React 19, Vite, Tailwind, React Router; Node 18.18+ (20 recommended), Express,
Mongoose 8, MongoDB; JWT with httpOnly refresh cookies, Google sign-in, email verification;
Socket.IO; Redis and BullMQ (optional); Razorpay; Cloudinary; Capacitor 8.

## Quick start

Prerequisites: Node.js 20, MongoDB (local or Atlas). Redis is optional for a single instance.

### Backend

```bash
cd backend
cp .env.example .env          # then fill in real values; never commit .env
npm ci
npm run dev                   # http://localhost:5000  (health: /api/v1/health/ready)
```

Generate a JWT secret:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Optional: `npm run seed:admin` creates the first super admin from `SUPER_ADMIN_*` values.

### Frontend

```bash
cd frontend
cp .env.example .env          # VITE_API_BASE_URL must end with /api/v1
npm ci
npm run dev                   # http://localhost:5173
```

## Environment variables

Every variable the backend reads is listed in `backend/.env.example` with a placeholder or a
commented default. The frontend variables are in `frontend/.env.example`.

Rules:
- `.env` files hold secrets. They are git-ignored at the root and in `backend/`. Never copy
  them into a ZIP, a chat, or a commit. Share only the `.env.example` files.
- `VITE_*` values are bundled into the public build. They must never contain secrets.
- `VITE_API_BASE_URL` includes `/api/v1`. `VITE_SOCKET_URL` is the server root, without `/api/v1`.

## Testing

| Suite | Command | Needs | Last run |
|---|---|---|---|
| Backend syntax | `find . -name "*.js" -not -path "./node_modules/*" -exec node --check {} \;` (from `backend/`) | Node | 197 files, 0 failures |
| Backend unit | `cd backend && npm test` | Node | 488 pass, 0 fail |
| Backend integration | `cd backend && npm run test:integration` | MongoDB replica set and Redis (see below) | 131 pass, 0 fail, 0 skipped |
| Frontend lint | `cd frontend && npm run lint` | Node | 0 errors, 8 warnings (fast-refresh notices) |
| Frontend unit | `cd frontend && npm test` | Node | 79 pass, 0 fail |
| Frontend build | `cd frontend && npm run build` | Node | Pass |
| Android sync | `npm run build && node node_modules/@capacitor/cli/bin/capacitor sync android` | Node | Pass (web assets and config copied) |
| Android APK | `cd android && ./gradlew assembleDebug` | Android SDK, JDK 17 | Not run (SDK not available in this environment) |

Integration tests skip the optional parts unless these are set. Run them against a local
database only, never production:

```
MONGO_TEST_URI=mongodb://127.0.0.1:27017/kaamsetu_integration_test?replicaSet=rs0
REDIS_TEST_URL=redis://127.0.0.1:6379
REDIS_URL=redis://127.0.0.1:6379
MONGO_TRANSACTION_TESTS=1 MONGO_AGGREGATION_TESTS=1 MONGO_CONCURRENCY_TESTS=1
```

Transactions need a replica set. A single-node replica set is enough:
`mongod --replSet rs0`, then `rs.initiate()`.

## Continuous integration

`.github/workflows/ci.yml` runs on push to `main` and on pull requests:
- Backend: syntax check of every file, then unit tests.
- Backend integration: MongoDB 7 single-node replica set (Docker) and Redis 7 service, then the
  integration suite with all optional flags.
- Frontend: `npm run lint`, `npm test`, `npm run build`.

The workflow file was validated as YAML, but it has not yet been run on GitHub Actions.

## Deployment

| Part | Target | Configuration |
|---|---|---|
| Backend | Render Web Service | Root `render.yaml` (`rootDir: backend`, health check `/api/v1/health/ready`) |
| Frontend | Vercel | `frontend/vercel.json` (SPA rewrite). Build command `npm run build`, output `dist` |
| Database | MongoDB Atlas | `MONGO_URI` |
| Cache and queues | Redis (optional) | `REDIS_URL`. Needed only when running more than one backend instance |

`backend/render.yaml` also exists. Check which blueprint the Render service actually uses
before editing either one.

### Production checklist

1. Backend env: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (32+ characters, not a
   placeholder; the server refuses to start otherwise), `CLIENT_URL` and `CORS_ORIGIN` set to
   the real frontend origin (comma-separated for several), `TRUST_PROXY=1` behind Render.
   For the Android app, add `https://localhost` to `CORS_ORIGIN` (Capacitor's WebView origin).
2. Email: SMTP credentials for verification and reset emails. Many hosts, including Render,
   block outbound SMTP ports. If email times out, use an HTTPS email API instead.
3. Frontend env: `VITE_API_BASE_URL=https://<backend>/api/v1`, `VITE_SOCKET_URL=https://<backend>`,
   `VITE_GOOGLE_CLIENT_ID`. Redeploy after any change, because Vite bakes these in at build time.
4. Google OAuth client: add the frontend origin to Authorized JavaScript origins, and
   `<origin>/google-callback` to Authorized redirect URIs. If the consent screen is in
   Testing mode, add the sign-in accounts as test users.
5. Razorpay: start with test keys. Set the webhook URL to
   `https://<backend>/api/v1/payments/webhook` and set `RAZORPAY_WEBHOOK_SECRET`.
6. Cloudinary credentials for profile photos.
7. Run `npm run seed:admin` once against the production database.

### Rotation

If any `.env` file was ever shared, rotate every secret in it: database password, `JWT_SECRET`
(this signs everyone out), Razorpay key secret and webhook secret, SMTP password, Cloudinary
secret, and the super-admin password.

## Authentication

- Customers and workers: email and password, phone-number login with a one-time code (SMS sender
  not yet implemented, see limitations), or Google sign-in.
- Google sign-in (phone app): the browser returns to `/google-callback` with an ID token. The
  backend verifies it against `GOOGLE_CLIENT_ID` and signs the user in directly (`POST /auth/google`).
  No email code is sent.
- Access tokens are short-lived. The refresh token is an opaque value stored hashed in an
  httpOnly cookie. Logout and session revocation are enforced.
- Roles: `user`, `worker`, `admin` (with per-permission and city scope), `super_admin`.

## Booking and payment rules

- Booking states: `pending` → `accepted` → `in_progress` → `completed`, plus `rejected` and
  `cancelled`. Every state change is an atomic conditional update, so two requests cannot both
  win (covered by the race integration tests).
- A customer can cancel only while the booking is `pending` or `accepted`. Payment can start
  only after `completed`, so a paid booking is never cancelled through the normal flow.
- Payment amount always comes from the server-side `booking.price`. Client amounts are ignored.
- Razorpay: the webhook is verified with HMAC over the raw request body. The captured amount must
  match the stored order. The webhook is idempotent.
- Commission is snapshotted on each payment. Commission and worker amounts always add up to the
  booking amount (covered by tests on edge amounts).
- Cancel and reject reasons are trimmed and capped at 500 characters.

## Known limitations

- **Phone OTP SMS is not implemented.** `SMS_PROVIDER` has no real sender yet. In production the
  OTP send fails closed, so phone-number login cannot complete in production. Email and Google
  login work.
- **No automated refunds.** The payment model has a `refunded` state and an audit action, but no
  refund endpoint exists. Refunds must be handled manually for now.
- **Razorpay test-mode run not performed end-to-end.** Signature, webhook and amount logic are
  covered by integration tests with mocked Razorpay data. A live test-mode checkout still needs to
  be run before launch.
- **Android APK not built here.** The Android SDK and Gradle hosts were unreachable from the build
  environment, so `gradlew assembleDebug` was not run. `cap sync` passes.
- **Android package ID is still a placeholder** (`com.example.app`) in `capacitor.config.json` and
  `android/app/build.gradle`. Pick the permanent ID before publishing; it cannot be changed after
  the first Play Store upload.
- **Google sign-in inside the APK is not wired up.** The web flow returns to a registered web URL,
  which the WebView cannot do. Use a native Google sign-in plugin or Capacitor's Browser plugin
  before shipping Google login in the app.
- **Location permissions** (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`) are declared in the
  manifest. The runtime permission prompt has not been tested on a device.
- **Frontend lint has 8 warnings, no errors.** They are `react-refresh` notices about components
  that also export hooks or constants. Fixing them means moving exports into separate files.
- **Legal pages are templates.** `frontend/src/pages/Legal/legalContent.js` must be reviewed by a
  lawyer before launch.
- **AI features** advertised on the landing page are not implemented. Worker recommendation is
  rule-based.
- **No browser end-to-end tests.** The UI flows were checked by hand on devices, not by an automated
  browser test suite.

## Build history

`docs/phases/` holds the per-phase reports and test plans. `docs/audit/` holds the audit
notes. Older status claims in those folders may be out of date. This README reflects the code
and test results at the time of the last update.
