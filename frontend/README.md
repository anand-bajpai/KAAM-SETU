# KaamSetu — Frontend

Production-ready landing page built with React 19, Vite, Tailwind CSS, and Framer Motion.

## Stack

- **React 19** + **Vite** — fast dev server, optimized production build
- **Tailwind CSS** — utility-first styling with a custom navy/orange design system
- **Framer Motion** — scroll reveals, hover micro-interactions, counters
- **React Router** — routing shell ready for future pages (Dashboard, Auth, Worker Profile)
- **React Hook Form** — the hero search bar (and future forms)
- **Axios** — centralized API client with interceptors, ready for backend integration
- **React Icons** — Feather + Game icon sets used throughout
- **React Helmet Async** — per-page SEO meta tags

## Getting Started

```bash
npm install --legacy-peer-deps
npm run dev       # http://localhost:5173
npm run build     # production build to dist/
npm run preview   # preview the production build locally
```

> **Why `--legacy-peer-deps`?** `react-helmet-async@2.0.5` declares a peer dependency on React
> ≤18. It works correctly with React 19 in practice; the flag just silences npm's peer-resolution
> warning until the package publishes an updated peer range.

Copy `.env.example` to `.env` and fill in values before connecting to a real backend:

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
│   └── Home/Home.jsx       # Composes every landing page section + SEO <Helmet>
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
