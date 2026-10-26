# Phase 4 (configuration) and Phase 5 (frontend) review

Scope: static review of the frontend routing and auth guards, storage and output handling,
deployment configuration, plus the Android project. Checks were run in a sandbox. Nothing here
was tested on a device or against live Vercel, Render or Google services.

## Verified OK

| Area | Evidence |
|---|---|
| Tokens not stored in localStorage | Only non-secret hints are stored (session hint, language, location, prompt flags). Access token is kept in memory; refresh uses an httpOnly cookie. |
| No raw HTML injection | Only `innerHTML = ""` (clearing a container) in `GoogleSignInButton.jsx`. |
| No leftover console logging | 0 `console.log` or `console.debug` calls in frontend app code. |
| No silent error swallowing | 0 empty catch blocks in frontend app code. |
| Session restore | `AuthContext` shows a loading state, does a single silent refresh per 401 (requests are shared), and treats a dead session as logged out. |
| Role guards on dashboards | `/user/dashboard` user, `/worker/*` worker, `/admin/*` admin or super_admin, `/super-admin/*` super_admin. Backend enforces the same roles. |
| Customer and worker mobile pages | `MobileBookings`, `MobileWallet` and `MobileBook` show a login prompt to guests and fetch data only when authenticated. |
| External links | Both `target="_blank"` links already have `rel="noopener noreferrer"` (on the following line). |
| SPA routing | `frontend/vercel.json` rewrites all paths to `index.html`. |
| Secrets in source | No real secrets found in git-tracked files (scan of known key formats). |

## Fixed in this pass

- Android: `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` permissions added. Without them the
  WebView silently blocks `navigator.geolocation`.
- Android: app name corrected to `KaamSetu` in `strings.xml` and `capacitor.config.json`.
- Env examples: `backend/.env.example` now covers every variable the backend reads.
- README: test counts, commands, deployment notes, limitations and the Android status rewritten to
  match verified results.

## Open items

- Android package ID is still the placeholder `com.example.app` (`capacitor.config.json`,
  `android/app/build.gradle`, `android/app/src/main/res/values/strings.xml`). Needs a decision.
- Android APK build not run: Android SDK and Gradle hosts were unreachable from the sandbox.
- Google sign-in inside the APK is not wired up (web redirect does not work in the WebView).
- Phone OTP needs an SMS provider. Production currently fails closed.
- Device-level checks still needed: location permission prompt, geolocation on Android, camera or
  file upload if used, and the full booking flow on a phone.
- Razorpay test-mode checkout not run end-to-end (needs test keys from the owner).
- 8 frontend lint warnings, no errors: `react-refresh` notices (components that also export hooks or
  constants). The stale `eslint-disable` directives (11 warnings) were removed in this pass.
