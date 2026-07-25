# KaamSetu — Backend

Express + MongoDB API skeleton. No auth or business routes are implemented yet — this is
intentionally a clean, secure foundation ready to plug real features into.

## Stack

- **Express.js** — HTTP server & routing
- **MongoDB + Mongoose** — ready to connect, no models yet
- **JWT (jsonwebtoken)** + **bcryptjs** — installed and ready for an auth module
- **Cloudinary** — configured client for future image/document uploads
- **Socket.IO** — initialized on the HTTP server, ready for real-time worker tracking / chat
- **Helmet, CORS, express-rate-limit, morgan** — security & logging middleware, already wired in

## Getting Started

```bash
cp .env.example .env    # fill in MONGO_URI, JWT_SECRET, Cloudinary keys
npm install
npm run dev              # nodemon, http://localhost:5000
```

The server boots and serves `/health` and `/api/v1` even if `MONGO_URI` is left empty — it logs a
warning and skips the DB connection instead of crashing, so you can develop the frontend against
a running server before the database is ready.

## Project Structure

```
backend/
├── server.js                  # App entry: middleware, routes, error handling, boot sequence
├── src/
│   ├── config/
│   │   ├── db.js              # Mongoose connection
│   │   └── cloudinary.js      # Cloudinary client config
│   ├── middleware/
│   │   └── errorHandler.js    # notFound (404) + centralized errorHandler
│   ├── routes/
│   │   └── index.js           # Mounted at /api/v1 — add new route modules here
│   ├── controllers/           # Empty — add controllers as routes are built
│   ├── models/                # Empty — add Mongoose schemas as features are built
│   ├── utils/                 # Empty — shared helpers (token signing, validators, etc.)
│   └── sockets/
│       └── index.js           # Socket.IO server, currently logs connect/disconnect only
```

## Endpoints currently available

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Uptime/health check |
| GET | `/api/v1` | API root — confirms the server is reachable |

## Adding a Feature (example: Workers)

1. **Model** — `src/models/Worker.model.js` (Mongoose schema)
2. **Controller** — `src/controllers/worker.controller.js` (business logic, imports the model)
3. **Routes** — `src/routes/worker.routes.js`, then in `src/routes/index.js`:
   ```js
   import workerRoutes from "./worker.routes.js";
   router.use("/workers", workerRoutes);
   ```
4. **Frontend** — call it from `frontend/src/services/api.js`'s `apiClient`.

## Security Notes

- `helmet()` sets sensible security headers by default.
- Global rate limiting is applied (300 requests / 15 min per IP) — tighten this per-route once
  auth and booking endpoints exist (e.g. stricter limits on login/OTP endpoints).
- CORS is locked to `CLIENT_URL` from `.env` — update it for staging/production origins.
- Never commit `.env` — only `.env.example` is tracked.
