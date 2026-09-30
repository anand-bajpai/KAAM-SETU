# PHASE 11A — KaamSetu Production Backend Deployment

## FINAL STATUS: DEPLOYMENT BLOCKED

Per spec section 32/33: no deployment was performed, and this report
does not claim one happened. Below is exactly why, and exactly what
unblocks it — split into what needs YOUR action vs. what I can pick
up the moment you're ready.

| # | Reason | Where | Code change needed? | Platform/account action needed? |
|---|---|---|---|---|
| 1 | No deployment platform connector connected (by your request, this phase) | — | No | **Yes** — connect Render/Railway, or deploy manually from the config below |
| 2 | This directory is not a Git repository — no branch/remote/commit history exists (checked in the 10E-4 → 11A handoff) | project root | No | **Yes** — `git init`, commit, push to a remote (GitHub, etc.) |
| 3 | No real MongoDB Atlas / Razorpay / SMTP / Cloudinary credentials available in this session | — | No | **Yes** — provided by you, entered directly into the platform's secret dashboard, never pasted into chat |

Nothing above requires a code change — the application itself passed
PHASE 10E-4 clean (174/174 tests, no duplicate indexes, no secret
leaks, correct health/readiness/rate-limit/shutdown behavior). This
phase is blocked purely on infrastructure setup and credentials that
only you can supply.

---

## 1. Platform recommendation (unchanged from the initial check)

**Render**, config-as-code prepared at `render.yaml` (repo root).
**Railway** is an equally valid alternative if you prefer it — the
same `npm ci` / `npm start` / `/api/v1/health/ready` shape applies,
just expressed through Railway's own config format instead.

Both were ruled correct, and any serverless/functions-only platform
was ruled out, because `src/sockets/index.js` attaches Socket.IO to
the same long-running HTTP server Express uses — that needs a
persistent process, not a function that spins up per-request.

## 2. Exact deployment configuration prepared this phase

**`render.yaml`** (repo root) — Render "Web Service" blueprint:
- `buildCommand: npm ci` (never `npm install` as primary — spec
  section 4)
- `startCommand: npm start` → runs `node server.js` (never `nodemon`
  in production — spec section 5)
- `healthCheckPath: /api/v1/health/ready` — unauthenticated, confirms
  MongoDB is actually connected, not just that the process is alive
  (spec section 13)
- Every env var the codebase actually reads (cross-checked against
  `.env.example`) is listed by name, with `sync: false` on every
  secret so Render prompts you to type the real value into its own
  encrypted dashboard — no value is filled in in this file
- `NODE_ENV=production` and `TRUST_PROXY=1` are the only two values
  pinned directly, since they're correct for Render's architecture
  specifically (Render's edge sits exactly one hop in front of your
  app) and aren't secrets
- `CLIENT_URL`/`CORS_ORIGIN` are left as `sync: false` (i.e., you
  fill them in) rather than guessed at or pointed at Render's own
  temporary `*.onrender.com` URL — spec section 10 explicitly says
  the platform's own backend URL must never silently become the CORS
  frontend origin

## 3. If you deploy manually (no connector, no blueprint)

1. `git init` this repo, commit, push to GitHub (or wherever your
   Render/Railway account can pull from).
2. In Render: New → Web Service → connect the repo → Render will
   detect `render.yaml` and pre-fill the service from it, or set the
   four fields (build/start command, health check path, env vars)
   by hand using the values in `render.yaml` above if you're not
   using the blueprint flow.
3. Fill in every `sync: false` var in Render's dashboard with your
   real values. Use **Razorpay TEST credentials** (`rzp_test_...`)
   for this phase — do not switch to live (spec section 21).
4. Deploy. Watch the build/deploy logs for exactly what spec section
   15 lists: app started, MongoDB connected, Socket.IO initialized,
   no secret values printed, no crash loop.

## 4. Razorpay webhook — exact route (verified against source)

```
POST <your-production-backend-url>/api/v1/payments/webhook
```
Confirmed against `src/routes/index.js` (`router.use("/payments",
paymentRoutes)`) and `src/routes/payment.routes.js`
(`router.post("/webhook", razorpayWebhook)`) — not invented. Configure
this in the Razorpay dashboard **only after** the backend has a real
live URL, and in **test mode** only this phase (spec section 22).

## 5. Live testing — not yet possible

Spec sections 16–28 (live health/auth/RBAC/booking/payment/webhook/
Socket.IO/rate-limit/performance checks against the deployed URL)
cannot run until a real backend URL exists. Once deployed, tell me
the URL and I'll run through that checklist against it directly.

## 6. Rollback (documented per spec section 31, not performed — nothing is deployed to roll back)

Render keeps every previous successful deploy. To roll back:
Dashboard → the service → **Deploys** tab → find the last known-good
deploy → **Rollback to this deploy**. This redeploys that exact prior
build; it does not touch your MongoDB data (Render has no
database-migration step in this project — there's nothing to reverse
on the DB side for a code rollback). If a bad deploy already wrote
bad data via the API before you catch it, that's a data-fix problem,
not something `render.yaml`/rollback addresses — handle it
separately and deliberately, never via an automatic rollback.

## 7. Frontend

Per spec section 30: no frontend exists in this repository (confirmed
during the 10E-1 audit and unchanged since). Once the backend is
actually deployed:

```
BACKEND DEPLOYED
FRONTEND INTEGRATION PENDING
```

The frontend, whenever it exists, will need `VITE_API_URL` pointed at
`<backend-url>/api/v1` and `VITE_SOCKET_URL` pointed at the bare
backend URL (Socket.IO shares the HTTP server/port — see
`src/sockets/index.js`).

---

## What I need from you to move this forward

Pick one:
- **Git + manual deploy**: push this repo to GitHub yourself, create
  the Render/Railway service by hand using `render.yaml` as the
  reference, fill in the real secrets in their dashboard, deploy, then
  send me the live URL — I'll run the full live-test checklist
  (sections 16–28) against it.
- **Connector, later**: if you change your mind, the Render/Railway
  connectors are still available and I can drive the whole thing
  (create service, set env vars from values you give me directly in
  chat only for non-secret ones, watch deploy logs, run live tests)
  in one continuous flow.
