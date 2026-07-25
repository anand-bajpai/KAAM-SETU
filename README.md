# KaamSetu

**Har Kaam Ke Liye, Sahi Insaan Se Jude.**

India's most trusted workforce platform — connecting customers with verified electricians,
plumbers, masons, carpenters, painters, AC technicians, CCTV installers, contractors, interior
designers and more.

This repository currently ships the **public landing page** and a **backend skeleton**. There is
intentionally no dashboard, authentication, or live API yet — the codebase is structured so those
can be added without refactoring what already exists.

```
KaamSetu/
├── frontend/   → React 19 + Vite + Tailwind landing page (see frontend/README.md)
└── backend/    → Express + MongoDB API skeleton (see backend/README.md)
```

## Quick Start

### 1. Frontend (landing page)

```bash
cd frontend
npm install --legacy-peer-deps   # react-helmet-async hasn't published official React 19 peer support yet
npm run dev                      # http://localhost:5173
```

### 2. Backend (API skeleton)

```bash
cd backend
cp .env.example .env             # fill in MONGO_URI, JWT_SECRET, Cloudinary keys, etc.
npm install
npm run dev                      # http://localhost:5000
```

The backend runs and exposes `/health` and `/api/v1` even without a Mongo connection configured —
it logs a warning and skips the DB step, so the landing page's contact/newsletter forms can be
developed against it before real persistence is wired in.

## What's implemented

| Area | Status |
|---|---|
| Landing page (all 15 sections from the brief) | ✅ Done |
| Responsive design (mobile → desktop) | ✅ Done |
| SEO (meta tags, OG, Twitter Card, JSON-LD, sitemap, robots.txt) | ✅ Done |
| Accessibility (ARIA, focus states, reduced-motion) | ✅ Done |
| Framer Motion animations (scroll reveal, counters, hover) | ✅ Done |
| Express server, security middleware, error handling | ✅ Done |
| MongoDB, JWT, Cloudinary, Socket.IO | 🔧 Configured, not wired to routes |
| Auth, Dashboard, real API endpoints | ⏳ Not started (by design, per brief) |

## Next steps when you're ready to extend this

1. Add `models/` (User, Worker, Booking, Review) in `backend/src/models`.
2. Add `controllers/` + route modules, mount them in `backend/src/routes/index.js`.
3. Add an `auth.routes.js` using the already-installed `bcryptjs` + `jsonwebtoken`.
4. Point `frontend/src/services/api.js` calls at the new endpoints — the Axios client, interceptors,
   and `.env` wiring are already in place.
5. Add a `Dashboard/` page and protected routes in `frontend/src/pages` + `App.jsx` once auth exists.
