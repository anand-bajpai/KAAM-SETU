# KaamSetu — Mobile customer flow

Phone par (viewport < 768px) website ek app jaisi dikhti hai. Desktop par purana
site bilkul waisa hi rehta hai.

## Screen flow

1. **Splash** (`/`) — full-screen logo. 1.6 sec baad:
   - login hai → `/app` (customer) ya apna dashboard (partner/admin)
   - login nahi → `/welcome`
2. **Welcome** (`/welcome`) — "Mobile number se continue", "Naya account banayein",
   Google sign-in (agar configured ho), **Skip login**, aur Partner ban'ein link.
3. **Login** (`/login`) — 2 step: mobile number (+91) → password. Google bhi yahin.
   **Register** (`/register`) — naam, email, phone, password (backend inhi ko maangta hai).
4. **Home** (`/app`) — 
   - Top: service location (left, auto-detect; tap karke badal sakte hain) + profile (right)
   - Search bar (service ka naam type karein, filter ho jaata hai)
   - Offer banner, quick chips, service grid, trust section
   - Bottom tab bar: **Home · Bookings · Wallet**
   - Footer mobile par nahi dikhta
5. **Book** (`/app/book`) — service tap karne par. Guest ko "Booking ke liye login karein"
   gate dikhta hai; login ke baad wahi service aur city prefilled milti hai.
6. **Bookings** (`/app/bookings`) — Upcoming / Previous tabs (booking ki status ke saath).
7. **Wallet** (`/app/wallet`) — payment history (booking ke payments). Wallet balance
   feature backend mein abhi nahi hai, isliye ₹0 dikhta hai.
8. **Profile** (`/app/profile`) — profile, my bookings, edit profile, password,
   help, terms, privacy, partner ban'ein, log out.

## Files

- `src/hooks/useIsMobile.js` — `(max-width: 767px)` breakpoint
- `src/context/LocationContext.jsx` — GPS + manual location, localStorage mein save
- `src/mobile/geo.js` — reverse geocoding (OpenStreetMap Nominatim)
- `src/mobile/mobileRoutes.js` — mobile paths, role-based home
- `src/mobile/*.jsx` — screens (Splash, Welcome, MobileLogin, MobileRegister, MobileHome,
  MobileBook, MobileBookings, MobileWallet, MobileProfile, LocationSheet, BottomNav, BottomSheet)
- `src/App.jsx` — mobile par mobile screens, desktop par purane pages
- `src/layouts/MainLayout.jsx` — mobile flow pages par navbar hata diya; footer mobile par hidden
- `tailwind.config.js` — `sheet-up` animation
- `index.html` — `viewport-fit=cover` (notch wale phone ke liye)

## Setup / environment

- `VITE_API_BASE_URL` — backend URL (default `http://localhost:5000/api/v1`)
- `VITE_GOOGLE_CLIENT_ID` — set ho to Google sign-in button dikhega; warna chhupa rahega

## Backend ke saath limits (jaanna zaroori hai)

- **Phone OTP login abhi nahi hai.** Mobile login phone + password se hota hai (existing
  `POST /auth/login`). OTP ke liye backend mein SMS provider aur verify endpoint chahiye;
  `MobileLogin.jsx` mein password step ki jagah OTP step aa sakta hai.
- **Signup ke liye email zaroori hai** (`POST /auth/register` ka rule).
- **Wallet balance nahi hai.** Wallet screen booking payments dikhati hai.
- Location ke liye Nominatim free hai par production traffic ke liye Google/Mapbox geocoding
  backend se lagayein.

## Test karne ka tareeka

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```
Chrome DevTools → Toggle device toolbar (Ctrl+Shift+M) → iPhone/Android select karein,
ya phone par same network se open karein.
