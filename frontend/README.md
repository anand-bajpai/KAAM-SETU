# KaamSetu — Frontend

React 19 + Vite + Tailwind CSS web app for KaamSetu: landing page, authentication, worker
discovery, booking, payments, dashboards for all four roles, notifications and account
management. Talks to the backend in `../backend` over REST + Socket.IO.

## Stack

- **React 19** + **Vite**, **React Router 7** (routes are code-split with `React.lazy`)
- **Tailwind CSS** — navy/orange design system
- **Framer Motion** — landing-page animation
- **Axios** — one shared client (`src/services/api.js`) that attaches the JWT
- **Socket.IO client** — real-time notifications
- **React Hook Form**, **React Icons**, **React Helmet Async**

## Getting Started

```bash
npm ci
npm test
npm run dev       # http://localhost:5173
npm run build     # production build to dist/
npm run preview   # preview the production build locally
npm run lint      # ESLint 9 (flat config: eslint.config.js)
```

> `frontend/.npmrc` sets `legacy-peer-deps=true`, so a plain `npm install` / `npm ci` works
> (some dependencies have not yet published React 19 peer ranges).

Environment variables (`.env`, see `.env.example`):

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend API base, including `/api/v1` (default `http://localhost:5000/api/v1`) |
| `VITE_SOCKET_URL` | Socket.IO origin (optional; derived from the API URL) |

Copy the example file first:

```bash
cp .env.example .env
```

## Project Structure

```
src/
├── animations/       # Shared Framer Motion variants (fadeUp, slideIn, stagger, etc.)
├── assets/           # Static images/illustrations (currently using hosted Unsplash images)
├── components/
│   ├── common/       # Button, Container, SectionHeading — reused across every section
│   ├── Navbar/
│   └── Footer/
├── constants/        # index.js — single source of truth for nav links, categories,
│                     # stats, testimonials, FAQs, footer links, etc. No hardcoded content
│                     # lives inside components.
├── hooks/
│   ├── useCountUp.js       # Animated number counter (Statistics section)
│   └── useScrollReveal.js  # IntersectionObserver wrapper for scroll-triggered reveals
├── layouts/
│   └── MainLayout.jsx      # Navbar + <Outlet /> + Footer shell for all routed pages
├── pages/
│   ├── Home/               # Landing page (composes every section in src/sections)
│   ├── Auth/               # Login (email/phone), register, verify email, reset/change password
│   ├── Account/            # Profile (+photo), settings
│   ├── Workers/            # Search, public worker profile (/workers/:id)
│   ├── Services/           # Public service catalog
│   ├── Bookings/           # Booking details (/bookings/:id)
│   ├── Dashboard/          # User / worker / admin / super-admin dashboards, complaints, admin bookings
│   ├── Notifications/      # Full notification history
│   ├── Legal/              # About, contact, terms, privacy, refund, worker agreement
│   └── NotFound.jsx        # 404
├── sections/         # One file per landing page section (Hero, Categories, FAQ, etc.)
├── services/
│   └── api.js        # Axios instance with auth-token interceptor, ready for real endpoints
├── utils/
│   └── cn.js         # Tiny classNames combiner for conditional Tailwind classes
├── App.jsx           # React Router setup
├── main.jsx          # App entry point
└── index.css         # Tailwind layers + reusable component classes (.btn-primary, .card-surface...)
```

## Design System

Defined in `tailwind.config.js`:

- **Colors** — `navy-{50..950}` (primary brand color, `navy-800` = `#0B1F3A`) and
  `orange-{50..900}` (accent, `orange-500` = `#FF7A1A`)
- **Fonts** — `font-display` (Sora, headlines) and `font-body` (Inter, body copy)
- **Shadows** — `shadow-soft`, `shadow-card`, `shadow-glow`
- Reusable component classes in `index.css`: `.btn-primary`, `.btn-secondary`, `.btn-ghost`,
  `.card-surface`, `.glass-card`, `.section-eyebrow`

## Accessibility

- Semantic HTML (`<header>`, `<nav>`, `<main>`, `<footer>`, `<blockquote>`, heading hierarchy)
- Visible focus rings on every interactive element (`:focus-visible`)
- ARIA labels on icon-only buttons, `aria-expanded`/`aria-controls` on the FAQ accordion
- `prefers-reduced-motion` respected globally

## SEO

- `index.html` — full meta tags, Open Graph, Twitter Card, and an Organization JSON-LD schema
- `public/robots.txt` and `public/sitemap.xml` included
- Per-page `<Helmet>` block in `Home.jsx` for title/description/canonical overrides
- Semantic markup, descriptive `alt` text, and `loading="lazy"` on below-the-fold images

## Extending This Project

- **New page?** Add it under `src/pages/`, then add a `<Route>` in `App.jsx` — `MainLayout` already
  wraps every route with the Navbar/Footer.
- **New API call?** Add a function in `src/services/` that imports `apiClient` from `services/api.js`.
- **New section?** Add a component in `src/sections/`, pull any copy/data from `src/constants/index.js`
  rather than hardcoding it inline.
