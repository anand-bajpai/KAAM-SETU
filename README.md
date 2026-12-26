# KaamSetu

**Har Kaam Ke Liye, Sahi Insaan Se Jude.**

A marketplace that connects customers with verified electricians, plumbers, carpenters,
painters, AC technicians and other skilled workers — with booking, payments, commission
settlement, reviews, complaints and admin tooling.

```
KaamSetu/
├── frontend/   React 19 + Vite + Tailwind web app        (see frontend/README.md)
├── backend/    Express + MongoDB API (+ Redis/BullMQ)     (see backend/README.md)
└── docs/phases/  Build history: per-phase reports, test plans, audits
```

## What is in the box

**Backend** — JWT auth with 4 roles (user / worker / admin / super_admin), email OTP
verification, password reset, password and optional SMS/Google sign-in, rule-based worker matching,
booking lifecycle, cash + Razorpay payments (webhook signature verified), commission,
earnings and settlements, reviews, complaints, admin dashboards and financial reports,
audit logs, Socket.IO real-time notifications, optional Redis cache and BullMQ queues
(email / notification / cleanup), security middleware (Helmet, CORS, rate limits,
sanitisation), profile-photo upload via Cloudinary.

**Frontend** — landing page, register/login (customer + worker), worker search and public
worker profiles, service catalog, role-based dashboards (customer, worker, admin, super
admin), booking details, complaints, notifications page, profile/settings, static
info + legal pages, 404 page. Routes are code-split.

## Quick start

Use Node.js 24, npm and a local MongoDB server. The API requires Node.js 20.19 or newer.
Use a MongoDB replica set for transactional payments. A standalone development database
uses sequential writes without the same atomicity guarantees.

### API

From the repository root run these commands. On Windows PowerShell use
`Copy-Item .env.example .env` for each copy step. Preserve any existing local settings.

```sh
cd backend
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Put the generated value in `JWT_SECRET` and set `MONGO_URI` in the local file.
For an empty database, set your own `SUPER_ADMIN_EMAIL` and strong
`SUPER_ADMIN_PASSWORD`, then run the two seeds in order.

```sh
npm run seed:admin
npm run seed:categories
npm run dev
```

Remove the seed password from the environment once setup is complete. Check
`http://localhost:5000/api/v1/health/ready`. To try booking, approve an available
worker for the customer's city and category. Admins can add services to the public catalog.

### Web and Android

Open a second terminal at the repository root.

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. The desktop home is informational. Use a phone or a browser
viewport narrower than 768 px for the customer sign-in and booking flow.
See [Mobile flow](docs/mobile/MOBILE_APP_FLOW.md) for login options and payment states.

To prepare Android from the repository root, run `npm ci`, `npm --prefix frontend run build`
and `npx cap sync android`. Set a reachable HTTPS API origin before building for a device.
Configure the API to accept the app origin and check location permission and sign-in on a device.
The existing application ID is still `com.example.app`. Choose the final ID before publishing a new app.

## Verification

Run from the repository root.

```sh
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

For full integration coverage use a disposable local MongoDB replica set and Redis.
Each suite creates and drops its own randomly named test database. The test database
user needs permission to create and drop these databases. Use dedicated Redis databases.

```sh
export NODE_ENV=test
export MONGO_TEST_URI='mongodb://127.0.0.1:27017/kaamsetu_test?replicaSet=rs0'
export MONGO_TRANSACTION_TESTS=1 MONGO_CONCURRENCY_TESTS=1 MONGO_AGGREGATION_TESTS=1
export REDIS_URL=redis://127.0.0.1:6379/11 REDIS_TEST_URL=redis://127.0.0.1:6379/12
npm --prefix backend run test:integration
npm --prefix backend run verify:socketio-multi-instance
```

Check the skipped count. Missing services or flags can skip parts of the suite.
For the authenticated two-server check, also set `MONGO_URI` to that disposable test URI,
set a fresh test-only `JWT_SECRET` and run `npm --prefix backend run verify:authenticated-multi-instance`.

## Before deployment

- The root [Render blueprint](render.yaml) targets the backend. Set `NODE_ENV=production`,
  an independent `JWT_SECRET`, `MONGO_URI`, `CLIENT_URL`, `FRONTEND_URL`, `CORS_ORIGIN`
  and the proxy setting appropriate to your host. Multiple instances need shared Redis.
- Build the frontend with `VITE_API_BASE_URL=https://YOUR-API/api/v1`. Configure SPA
  rewrites as shown in [vercel.json](frontend/vercel.json). Keep secrets out of Vite variables.
- Verify email delivery, reset links and uploads using the SMTP and Cloudinary settings
  in [backend/.env.example](backend/.env.example). For Google sign-in, set the server's
  `GOOGLE_CLIENT_ID` to a web client ID. Mobile sign-in obtains this public ID from
  `/api/v1/auth/options`. Set `VITE_GOOGLE_CLIENT_ID` to the same ID for older APIs.
  Register the exact frontend origin and its `/google-callback` redirect for each
  environment where you want to test sign-in.
- For SMS set `SMS_PROVIDER=twilio`, the account SID, token and a suitable sender or
  messaging service. Test delivery with an approved template containing `{code}`.
  Local `console` mode prints test codes and is disabled in production.
- Start with Razorpay test credentials. Set the webhook secret and subscribe to
  `payment.captured` and `payment.failed` at `/api/v1/payments/webhook`.
  Check an actual test-mode capture, delivery retries and settlement before accepting funds.
  Captures with mismatched amounts or currency require manual reconciliation.
  Automated refunds are outside this flow.
- Review the [credential checklist](docs/security/CREDENTIAL_EXPOSURE_CHECKLIST.md),
  legal templates, contact details and public site URLs before launch. Tests use local
  databases and simulated providers. They cannot establish live delivery or credential rotation.
