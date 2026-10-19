# KaamSetu — Customer UI Audit and Changes (Phase 4)

Scope of this phase: the customer-facing homepage and the booking form, plus the claims shown to customers.
Verification is by frontend build, lint, and the pure-logic tests that can run without a browser. The frontend
has no test runner (see FEATURE_VERIFICATION_MATRIX item 19), so component behaviour is **not verified by any
test in this phase**.

## 1. Unsupported claims and fabricated content removed

These were shown to customers. Each one was either invented or contradicted by the code.

| Where | Shown to customers | Problem | Change |
|---|---|---|---|
| `sections/Statistics.jsx` (homepage) | 50,000+ customers, 10,000+ professionals, 500+ cities, 4.8 rating, 24/7 support | hard-coded, not from data | section removed from homepage; file and `hooks/useCountUp.js` deleted (no other user) |
| `sections/FeaturedWorkers.jsx` + `FEATURED_WORKERS` | invented names, photos, ratings, "Verified" badges | fabricated people | rebuilt on the live public search endpoint (`searchWorkers`, approved workers only); empty and error states; initials instead of photos; rating shown as "New" until reviews exist; constant deleted |
| `sections/Testimonials.jsx` + `TESTIMONIALS` | customer quotes, including a specific arrival time | not verifiable as real reviews | section removed from homepage; file and constant deleted |
| `sections/CitiesWeServe.jsx` + `CITIES_WE_SERVE` | "120+ cities", per-city worker counts | coverage and counts not from data | section removed from homepage; file and constant deleted |
| `sections/Hero.jsx` | "Trusted by 50,000+ Customers" | fabricated figure | "Admin-approved professionals for home services" |
| `sections/EmergencyBooking.jsx` | "Get help in 30 minutes", "Available 24/7" | response time not guaranteed by the product | "Need an urgent repair?" and a statement that availability depends on workers in the city |
| `sections/SafetyBanner.jsx` | "All professionals are background verified & trained" | no background check exists in the codebase | "Every professional is reviewed by a KaamSetu admin before their profile goes live. Only admin-approved professionals appear in search." |
| `constants` → WHY_CHOOSE_US | "Verified & Background Checked", "Service Warranty" | no background check; no warranty | "Admin-Reviewed Professionals"; "Complaints Are Reviewed" (the complaint flow exists) |
| `constants` → HOW_IT_WORKS | "warranty activated", "watch your worker arrive in real time" | no warranty; no live location | "Job marked complete. Payment follows the completed job." / "Follow each status change as the worker responds." |
| `constants` → FAQS (all five answers) | background checks, warranty, 30-minute matching, fixed-price claim | not supported | rewritten to describe the implemented behaviour only |
| `constants` → cost-estimate copy (two places) | "full estimate upfront", "transparent cost estimate before confirming" | no estimate exists before a booking is confirmed | "Pay only after the job is complete, by cash or online." |
| `pages/Home/Home.jsx` meta description | background-checked, warranty, 120+ cities, 30-minute matching | search-engine copy with unsupported claims | "Book approved electricians, plumbers, painters, carpenters and more. Pay only after the job is complete." |

Checked and kept: the worker dashboard's `STATS` constants in `WorkerEarningsSummary.jsx` and `WorkerBalanceCard.jsx`.
They name API fields (`totalEarnings`, `availableBalance`, …) and display server values; they are not invented.

Remaining known gap: the emergency section still shows the `CONTACT.emergencyPhone` call button. The number's
existence and ownership are configuration, not code, and were not verified.

## 2. Booking state preserved across an interrupted session

- **Problem:** the booking form kept everything the customer typed in React state. A session that ends mid-form
  (token expiry, re-login) remounted the form and the typed details were lost. Presets from the catalogue (category,
  city) survived because they travel in route state.
- **Change:** `utils/bookingDraft.js` stores the form's own fields in `sessionStorage` (tab-scoped, cleared when the tab
  closes). It holds no token, no identifier, and no worker id; each field is length-limited; storage errors are
  swallowed. `components/dashboard/BookingCreateForm.jsx` restores the draft on mount (route presets still win for
  category and city), saves on every change, and clears the draft after a successful booking.
- **Tests (executed):** `frontend/src/utils/__tests__/bookingDraft.test.js` — 10 / 10 pass. They cover round-trip,
  dropping unknown and identifier fields, truncation, non-string values, blank forms removing the draft, corrupt JSON,
  storage that throws, missing storage, and clear.
- **Not verified:** the component wiring. It needs a browser test that types, forces a remount, and checks the restored
  values.
- **Scope note:** the brief describes a guest typing before login. The booking form is behind login
  (`UserDashboard`), so a guest cannot type into it. The change protects the case that actually loses data today: a
  session ending mid-form.

## 3. Verified in this phase

| Check | Result |
|---|---|
| `npm run build` | passes (9.0 s after the last change) |
| `npm run lint` | 0 errors, 18 warnings (unchanged count) |
| `node --test frontend/src/utils/__tests__/bookingDraft.test.js` | 10 / 10 pass |
| Public search endpoint used by `FeaturedWorkers` | returns `workers` with `id`, `categories`, `city`, `rating`, `reviewCount`, `completedJobs`; approved workers only (covered by the backend privacy suite, `workerPrivacy` 7a and the search tests) |

## 3a. Browser verification (run after the changes above)

A headless Chromium drove the built frontend through the real backend (synthetic data in a test database).
Scripts and steps: `docs/audit/e2e/README.md`.

| Check | Result |
|---|---|
| Homepage at 1280px and 390px: removed claims absent ("50,000", "background verified", "warranty", "30 minutes", "24/7", "120+", "Trusted by") | none found |
| Homepage shows approved workers from the live API, hides the pending applicant | both approved workers shown; pending hidden |
| Page errors (JS exceptions) | none at either size |
| Horizontal overflow | none at either size |
| Featured-professionals row on a phone | **defect found and fixed**: the first card snapped flush to the screen edge (scroll snapping ignored the row's padding). `.swipe-row` in `index.css` now sets `scroll-px-4`. Re-checked by screenshot: card inset 16 px. |
| Booking draft: typed values stored in sessionStorage (no identifiers) | yes |
| Booking draft: restored after a page reload with the session intact | yes |
| Booking: submitted through the form, server created it ("Booking created!") | yes |
| Booking draft cleared after a successful booking | yes (`null`, fields empty) |
| Booking form on a phone (390px): overflow and fields outside the viewport | none (scroll width 390 = client width 390) |

Screenshots reviewed: homepage featured section (desktop and mobile) and the mobile booking form.

Console messages: `ERR_NAME_NOT_RESOLVED` for external assets that the sandboxed network cannot reach. Not an
application error.

Environment finding: serving the frontend on `localhost` and the API on `127.0.0.1` made the browser drop the
SameSite refresh cookie, so the session could not survive a reload. The browser checks use `127.0.0.1` for both.
Production shares a site between frontend and API; this must be confirmed on the real domains in staging.

Not browser-tested: the search page, the worker profile page, the booking details page, notifications, the other
dashboards, tablet widths, keyboard navigation, and screen readers. The loading and error states of the featured
section are implemented but were only observed in the ready state.

## 3b. Second browser pass: search, public profile, booking details, footer

| Check | Result |
|---|---|
| Search results (`/workers/search?city=Ghaziabad`) show the approved worker, hide the pending applicant, and leak no private value | yes (desktop); no horizontal overflow at 390px |
| Search with no matches shows an empty-state message | yes: "No available workers found for this service/location." |
| Public worker profile (`/workers/:id`) | **not verified in the browser.** The profile endpoint aggregates ratings with `$avg`, which the local MongoDB stand-in does not implement (HTTP 500). The same endpoint's privacy is covered by the API tests. Re-run on a real MongoDB. |
| Booking details (`/bookings/:id`): status, worker, address, payment status, complaint link | shown; no private worker value; no page errors |
| Cancel from booking details | **added** (it existed only in the bookings list, but the brief asks for actions to be consolidated in details). Shown only to the customer for `pending` and `accepted`, which matches the backend rule. Asks for confirmation. Shows the server's error on refusal. Browser-verified: button shown for a pending booking; after confirming, status is `cancelled` on the page and on the server; no button for an already-cancelled booking. |
| Footer email sign-up | **dead control removed.** It showed "Thanks for subscribing!" without saving anything, and no subscription backend exists. It is replaced by an honest note and a link to Contact Us. Browser-verified: no form, no false success message. |

Defects found and fixed in this pass: the footer sign-up (misleading success message) and the missing cancel action
on booking details. Earlier defect: the featured row's first card snapped to the screen edge (fixed in Phase 4, part 1).

Saved browser checks: `docs/audit/e2e/` (`ui-search-profile.mjs`, `ui-booking-cancel.mjs`, `ui-footer.mjs`, plus the earlier
`ui-home.mjs` and `ui-draft.mjs`). Each takes its URLs, output folder, and synthetic password from environment variables.

## 3c. Booking review on the details page, and a defect in review creation

- **Added:** a "Your review" section on booking details for the customer on a completed booking. It shows the review form
  (the existing `ReviewForm`), or a confirmation once a review exists. The check uses the customer's own reviews.
- **Defect found and fixed (backend):** `createReview` stored the review, then awaited the worker's rating recalculation.
  A failure there was thrown to the customer after the review was saved. The customer saw an error, and a retry was then
  refused as a duplicate. The recalculation is now logged and no longer fails the request. The next review or moderation
  recalculates the rating. Also, the rating write now uses `updateOne` instead of `findByIdAndUpdate`, which avoids
  returning the document.
- **Tests (executed):** `backend/src/__integration_tests__/reviewRatingResilience.integration.test.js`, 3 / 3 pass. Against the
  original code, the defect case fails with the simulated aggregation error reaching the customer.
- **Browser-verified:** submitting a 4-star review shows the confirmation immediately, with no error. The server stores the
  rating and the comment. The confirmation survives a reload. No private value appears on the page.
- **Not verified:** the rating recalculation on the local stand-in (it still cannot run `$avg`, so the worker's displayed
  rating is not updated locally). Verify on a real MongoDB.

## 3d. Notifications page (browser-verified)

| Check | Result |
|---|---|
| Notifications list shows each item's title (3 synthetic items) | yes |
| Clicking an unread item marks it read on the server | yes (unread 2 → 1) |
| "Mark all as read" marks everything read on the server | yes (unread → 0) |
| Empty list shows "You have no notifications yet." | yes |
| Private values on the page | none |
| Horizontal overflow at 390px | none |

Not verified here: the duplicate-notification defect (Phase 16 F11, still open), so the matrix item for notifications stays
FAILED. Also not checked: pagination with more than one page, and the unread-only filter.

## 4. Not done in this phase (remaining Phase 4 work)

These are in the brief and are not implemented yet. Each one needs browser verification.

- Service search by PIN code and locality, and the filters (availability, price, rating, experience). The search
  backend has no PIN or locality field.
- Pagination or "load more" on the search page.
- The full booking journey (service → problem → address → schedule → worker → price → confirmation → tracking →
  completion → payment → review). Several steps exist; the price information step does not exist because the final price
  is set at completion.
- Consolidating booking actions into one details page: cancel is now there (section 3b). Review is still only in the bookings
  list. Rescheduling and quote approval do not exist (matrix item 9 and the rescheduling gap).
- Loading, error, and empty states across the remaining customer pages; keyboard and screen-reader review; touch-target
  review on mobile; the responsive check on tablet and desktop.
- Profile settings: browser-checked. Editing the full name and saving stores the new name on the server (`ui-profile.mjs`).
  The success message after saving was not detected in the page text, so only the stored value is claimed.
- Saved addresses: **not implemented.** There is no address book in the frontend or the backend. The only address is the one
  typed into each booking, and the profile's "Address" field is a single text field. Building an address book is a feature
  decision, not a test gap.
- Receipts: **not implemented for customers.** Payment records exist in the backend, but no customer-facing receipt view or
  download exists in the frontend.
- Frontend automated tests: none exist. The browser scripts above are not a test runner. Adding one is a dependency decision.

## 5. Files changed in this phase

- `frontend/src/sections/FeaturedWorkers.jsx` — rewritten on live data
- `frontend/src/sections/Hero.jsx`, `EmergencyBooking.jsx`, `SafetyBanner.jsx` — claims corrected
- `frontend/src/constants/index.js` — fabricated constants removed; feature, timeline, FAQ, and cost copy corrected; the internal warranty key renamed to `complaints`
- `frontend/src/pages/Home/Home.jsx` — three sections removed from the page; meta description corrected
- `frontend/src/components/dashboard/BookingCreateForm.jsx` — draft restore, save, and clear
- `frontend/src/utils/bookingDraft.js` and `frontend/src/utils/__tests__/bookingDraft.test.js` — new
- Deleted: `sections/Statistics.jsx`, `sections/Testimonials.jsx`, `sections/CitiesWeServe.jsx`, `hooks/useCountUp.js`
