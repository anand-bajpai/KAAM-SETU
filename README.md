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
verification, password reset, email **or phone** login, worker discovery + smart matching,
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

Prerequisites: Node.js 18.18+ (20 recommended), a MongoDB instance (local or Atlas).
Redis is optional.

### 1. Backend

```bash
cd backend
cp .env.example .env        # set MONGO_URI and JWT_SECRET at minimum
npm install
npm run seed:admin          # optional: creates the first super admin (see .env.example)
npm run dev                 # http://localhost:5000  (health: /api/v1/health)
```

Generate a JWT secret with
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

Everything else (SMTP, Razorpay, Cloudinary, Redis) is optional — the API still boots and
each feature is simply unavailable until its credentials are set.

### 2. Frontend

```bash
cd frontend
cp .env.example .env        # VITE_API_BASE_URL defaults to http://localhost:5000/api/v1
npm install
npm run dev                 # http://localhost:5173
```

### 3. Tests and build

```bash
cd backend  && npm test           # unit tests (node --test)
cd frontend && npm run build      # production build -> frontend/dist
```

`backend/npm run test:integration` needs a live MongoDB/Redis and is opt-in.
GitHub Actions (`.github/workflows/ci.yml`) runs the backend tests and the frontend build
on every push and pull request.

## Deployment

| Part | Target | Config |
|---|---|---|
| Backend | Render Web Service | `backend/render.yaml` (health check `/api/v1/health/ready`) |
| Frontend | Vercel / any static host | `frontend/vercel.json` (SPA rewrite), build `npm run build` |
| Database | MongoDB Atlas | `MONGO_URI` |
| Cache / queues | Redis (optional) | `REDIS_URL` — required only if you run more than one backend instance |

Production checklist:

1. Backend env: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (32+ chars), `CLIENT_URL` and
   `CORS_ORIGIN` = your real frontend origin, `TRUST_PROXY=1` behind Render.
2. Frontend env: `VITE_API_BASE_URL=https://<your-backend>/api/v1`
   (and `VITE_SOCKET_URL` if the socket origin differs).
3. Razorpay: start with **test** keys; set the webhook URL to
   `https://<your-backend>/api/v1/payments/webhook` and `RAZORPAY_WEBHOOK_SECRET`.
4. SMTP credentials for verification / reset emails; Cloudinary for profile photos.
5. Run `npm run seed:admin` once against the production database.

## Status and known gaps

Feature-complete for an MVP, with an extensive unit-test suite. **What has not yet been
verified end-to-end** is anything that needs live infrastructure: the full booking →
payment → commission → settlement flow against a real MongoDB, Razorpay test mode,
real SMTP email delivery and Cloudinary upload. Those are the first things to do after
deploying to a staging environment (see `docs/phases/PHASE_14*` for the exact checklists).

Not built yet: SMS/phone OTP verification (phone is stored and usable for login, but not
verified), the AI features advertised on the landing page (recommendation is rule-based;
cost estimation and voice search do not exist), and frontend tests.

The legal pages (`frontend/src/pages/Legal/legalContent.js`) are templates — have them
reviewed by a lawyer before launch.
