# KaamSetu — Backend

Express + MongoDB API for KaamSetu: authentication, worker discovery,
bookings, reviews, payments (cash + Razorpay), complaints, admin
dashboards, audit logging, real-time notifications over Socket.IO,
Redis-backed caching, and BullMQ background job queues for email,
real-time notification delivery, and scheduled maintenance.

**Background jobs (BullMQ, all optional — the app runs identically
with or without `REDIS_URL`):**

| Queue | Purpose | Fallback if Redis unavailable |
|---|---|---|
| `email` | Verification OTP / password-reset emails | Sends inline instead (`src/services/queueService.js`) |
| `notification` | Real-time Socket.IO nudge for an already-persisted Notification | Emits inline instead |
| `cleanup` | Scheduled maintenance only: clears expired OTP/password-reset token fields on `User`, trims old completed/failed BullMQ jobs | No fallback needed — nothing in a request path depends on it |

See `../docs/phases/PHASE_13B2B_CLEANUP_MONITORING.md` for the cleanup queue's full
safety policy, `GET /api/v1/admin/queues` for read-only job-count
diagnostics (admin-only), and `GET /api/v1/health/ready` for the
coarse Mongo/Redis/queue health signal.

> This backend is part of the full KaamSetu monorepo — see the
> [root README](../README.md) for how it fits together with `../frontend`.

## Stack

- **Express.js** — HTTP server & routing
- **MongoDB + Mongoose** — data layer
- **JWT (jsonwebtoken) + bcryptjs** — authentication (Bearer-token
  based; no cookies)
- **Cloudinary** — configured, optional image/document upload backend
- **Razorpay** — optional online payments, alongside cash
- **Socket.IO** — real-time, JWT-authenticated notification delivery
- **Helmet, CORS, express-rate-limit, express-mongo-sanitize, hpp** —
  security middleware
- **Centralized structured logger** (`src/utils/logger.js`) — redacts
  sensitive fields automatically, JSON output in production

## Getting Started (Development)

```bash
cp .env.example .env    # fill in MONGO_URI, JWT_SECRET at minimum
npm install
npm run dev              # nodemon, http://localhost:5000
```

The server validates `JWT_SECRET` at boot (`src/config/env.js`) and
exits immediately in production if it's missing, too short, or a known
placeholder. In development it only warns and continues, so you can
get the server running before every credential is filled in.

## Environment Variables

See [`.env.example`](./.env.example) for the full, categorized list —
every variable there is one actually read somewhere in the code (app
config, database, JWT, CORS, Cloudinary, Razorpay, email, logging,
rate limiting). Nothing in that file is speculative.

**Required to run at all:**
- `MONGO_URI` — MongoDB connection string
- `JWT_SECRET` — at least 32 random characters; production refuses to
  boot without a real value

**Required in production specifically:**
- `NODE_ENV=production` — switches error responses, logging format,
  and email behavior to production-safe modes
- `CORS_ORIGIN` — set to the real deployed frontend origin(s); never
  leave as `*` or a localhost default

**Optional / feature-gated** (the app runs fine without these; the
corresponding feature is simply unavailable):
- Cloudinary (`CLOUDINARY_*`) — image/document uploads
- Razorpay (`RAZORPAY_*`) — online payments (cash payment always works
  regardless)
- Email (`EMAIL_*`) — verification OTP / password reset emails

## Project Structure

```
backend/
├── server.js                  # Entry point: middleware, boot, graceful shutdown
├── src/
│   ├── config/                # env validation, db, cloudinary, razorpay, commission, trust proxy
│   ├── constants/             # shared enums (socket events, notification types, etc.)
│   ├── controllers/           # request handlers, one per resource
│   ├── middleware/            # auth, error handling, rate limiting, security, logging
│   ├── models/                # Mongoose schemas (User, Booking, Payment, Review, ...)
│   ├── routes/                # route modules, mounted under /api/v1 in routes/index.js
│   ├── services/               # business logic used by controllers (email, notifications, commission, ...)
│   ├── sockets/                # Socket.IO server, JWT auth, room management
│   └── utils/                  # logger, audit logger, shared helpers
```

## API Overview

All routes are mounted under `/api/v1`. Selected resource groups:

| Path | Purpose |
|---|---|
| `/api/v1/auth` | Register, login, email verification (OTP), password reset |
| `/api/v1/workers` | Worker discovery/search, profiles |
| `/api/v1/bookings` | Booking lifecycle (customer + worker + admin) |
| `/api/v1/payments` | Cash confirmation, Razorpay create/verify/webhook |
| `/api/v1/reviews` | Post-booking reviews |
| `/api/v1/notifications` | In-app notification list/read state |
| `/api/v1/complaints`, `/api/v1/admin/complaints` | Disputes |
| `/api/v1/categories`, `/api/v1/services` (+ `/admin/*` variants) | Catalog management |
| `/api/v1/earnings`, `/api/v1/settlements`, `/api/v1/admin/financial` | Worker payouts & platform commission |
| `/api/v1/admin` | Operational dashboard/analytics |
| `/api/v1/admin/audit-logs` | Read-only audit trail |
| `/api/v1/health`, `/api/v1/health/ready` | Liveness / readiness (see below) |

A legacy, unversioned `GET /health` also exists at the app root for
backwards compatibility.

## Authentication

JWT via `Authorization: Bearer <token>` header — no cookie-based
session is used anywhere in this project. Socket.IO connections
authenticate the same way (`auth: { token }` on connect, or an
`Authorization` header fallback for non-browser clients).

## Payments

Both **cash** and **Razorpay (online)** payment methods are supported
side by side (`src/models/Booking.js` `PAYMENT_METHODS`). Razorpay is
optional — if `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are unset, the
client is simply not built and online payments are unavailable, but
cash payments continue to work normally.

## Health Checks

- `GET /api/v1/health` — liveness only; never touches the database,
  always 200 if the process can respond at all.
- `GET /api/v1/health/ready` — readiness; checks the live Mongoose
  connection state, returns 503 if not connected.

Point orchestrator/load-balancer health checks at `/health/ready`, not
plain `/health`.

## Testing

```bash
npm test
```

Runs the full `node --test` suite across
`src/{services,config,middleware,utils,controllers,sockets}/__tests__`.

## Production Notes

- `NODE_ENV=production` changes error responses (no stack traces / raw
  driver errors to clients), logging (structured JSON to
  stdout/stderr), and email behavior (throws instead of silently
  simulating a send).
- `PORT` is read from the environment with a local default of `5000` —
  never hardcode a production port; deployment platforms inject this.
- CORS is locked to `CORS_ORIGIN` (falls back to `CLIENT_URL`) — never
  set to `*`.
- Set `TRUST_PROXY` explicitly for the real deployment topology (see
  `.env.example`) so rate limiting and logged client IPs are correct
  behind a reverse proxy/load balancer.
- Never commit `.env` — only `.env.example` (placeholders only) is
  tracked; see `.gitignore`.

Actual deployment (Dockerfile, hosting platform configuration, DNS,
etc.) is intentionally out of scope for this phase.

## Production Deployment (Generic Checklist)

This repository has not selected a specific hosting platform, so the
steps below are deliberately generic — they apply whether the target
is Render, Railway, a plain Docker host, or any other Node-compatible
PaaS. No platform-specific config file is included until a target is
chosen.

1. **Create a production environment** on your chosen host, with
   `NODE_ENV=production` set explicitly.
2. **Configure MongoDB** — point `MONGO_URI` at a production
   Atlas/self-hosted cluster with its own database name (never a
   shared dev database). The process refuses to start if this is
   unset in production.
3. **Configure JWT** — set `JWT_SECRET` to a real random value of at
   least 32 characters (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   and `JWT_EXPIRES_IN` (e.g. `7d`). The process refuses to start on a
   missing, too-short, or placeholder secret.
4. **Configure CORS** — set `CORS_ORIGIN` to the real deployed
   frontend origin(s), comma-separated if more than one. Never `*` or
   a `localhost` value in production. This repository has no frontend
   directory; leave this pointed at whatever frontend is deployed
   separately.
5. **Configure optional services** as needed — Cloudinary
   (`CLOUDINARY_*`), Razorpay (`RAZORPAY_*` + `RAZORPAY_WEBHOOK_SECRET`),
   and email (`EMAIL_*`). All three are feature-gated: the app boots
   and cash payments work fine with any/all of them unset.
6. **Set `PORT`** — most PaaS platforms inject this automatically;
   never hardcode a production port. The server binds to all
   interfaces (no `localhost`-only binding), so whatever port is
   provided is externally reachable.
7. **Set `TRUST_PROXY`** for the real deployment topology — `1` for a
   single reverse proxy/load balancer in front of the app (the common
   case), unset/`false` for no proxy, `true` only if every hop is one
   you control end-to-end. This affects rate-limit bucketing and
   logged client IPs.
8. **Run `npm ci`** (not `npm install`) so the exact versions locked
   in `package-lock.json` are installed.
9. **Run `npm start`** (`node server.js`). The process validates
   `JWT_SECRET` and `MONGO_URI` before accepting any traffic and exits
   immediately if either is missing/invalid.
10. **Point your platform's health check at `/api/v1/health/ready`**
    (not plain `/api/v1/health`) — it returns 503 until MongoDB is
    actually connected, so a load balancer won't route traffic to an
    instance that can't yet serve real requests.

**Not part of this checklist / deliberately out of scope:** running
`npm run seed:admin` automatically (must be run deliberately, once,
with real production env vars — never wired into the deploy/start
sequence, and it never logs the admin password), database migrations,
Redis/multi-instance Socket.IO scaling, and DNS.

**Socket.IO scaling note:** the current Socket.IO setup supports a
**single instance only** (attached directly to the one HTTP server
this process runs). Running more than one instance of this backend
behind a load balancer will split Socket.IO clients across instances
with no shared state between them — that requires a shared adapter
(e.g. `@socket.io/redis-adapter`), which is intentionally not added in
this phase.

## Security Notes

See `PHASE_10A_SECURITY_AUDIT.md` and `SECURITY_MATRIX.md` for the
detailed security posture and audit history of this project.
