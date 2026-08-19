# KaamSetu

**Har Kaam Ke Liye, Sahi Insaan Se Jude.**

India's most trusted workforce platform — connecting customers with verified electricians,
plumbers, masons, carpenters, painters, AC technicians, CCTV installers, contractors, interior
designers and more.

```
KaamSetu/
├── frontend/   → React 19 + Vite + Tailwind landing page (see frontend/README.md)
└── backend/    → Express + MongoDB API (see backend/README.md)
```

## Current state

This is the integrated, up-to-date snapshot of both halves of the project:

- **`frontend/`** — the public landing page (React 19 + Vite + Tailwind + Framer Motion),
  with an Axios API client and Socket.IO client already wired up and ready to point at a
  running backend (`VITE_API_BASE_URL` / `VITE_SOCKET_URL`, see `frontend/.env.example`).
  Dashboard/auth/booking *pages* for the frontend are not part of this snapshot yet — the
  backend they'd talk to is fully built (see below).

- **`backend/`** — a complete, production-hardened Express + MongoDB API. Unlike the
  frontend, this side of the project has moved well past a "skeleton": it now includes —

  - JWT authentication, RBAC (user / worker / admin / super_admin), OTP email
    verification, password reset
  - Worker discovery, booking lifecycle, reviews, complaints, admin dashboards
  - Payments (cash + Razorpay, with webhook signature verification), commission,
    settlements
  - Audit logging, structured logging, request IDs, security middleware
    (Helmet/CORS/rate-limiting/sanitization)
  - Real-time notifications over Socket.IO (JWT-authenticated)
  - **Redis-backed caching** for read-heavy public endpoints (services, categories,
    public worker listings), with graceful degradation — the app runs identically
    whether or not Redis is configured
  - **BullMQ background job queue** for outbound email (OTP verification, password
    reset), so the HTTP request never waits on SMTP — with automatic retry/backoff and
    an inline fallback if Redis/the queue is ever unavailable
  - A full automated test suite (217 tests) plus a separate, opt-in integration suite
    that verifies the Redis/queue code against a real Redis instance when one is
    available

  See `backend/README.md` and the `backend/PHASE_*.md` files for the detailed history of
  how each piece was built and verified.

## Quick Start

### 1. Backend (API)

```bash
cd backend
cp .env.example .env             # fill in MONGO_URI, JWT_SECRET at minimum
npm install
npm run dev                      # http://localhost:5000
```

The backend runs and serves `/api/v1` even without MongoDB or Redis configured — it logs a
warning and degrades gracefully (no cache, no background email queue, emails send inline)
rather than failing to start. See `backend/.env.example` for every variable it reads,
including the optional `REDIS_URL` (caching + email queue) and Razorpay/SMTP/Cloudinary
credentials.

### 2. Frontend (landing page)

```bash
cd frontend
npm install --legacy-peer-deps   # react-helmet-async hasn't published official React 19 peer support yet
npm run dev                      # http://localhost:5173
```

By default the frontend talks to `http://localhost:5000/api/v1` — set `VITE_API_BASE_URL`
(and `VITE_SOCKET_URL` if different) in `frontend/.env` to point it elsewhere.

## Deployment

The backend is set up for Render (`backend/render.yaml`) — see `backend/PHASE_11A_DEPLOYMENT.md`
for the deployment readiness notes. The frontend has no deployment configuration yet; it's a
standard Vite static build (`npm run build` → `frontend/dist`) that can be deployed to any
static host once ready.
