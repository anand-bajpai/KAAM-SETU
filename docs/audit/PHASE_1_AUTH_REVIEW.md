# Phase 1 (authentication and session security) review

Static review of the backend auth code, backed by the existing integration tests (which
passed against a local MongoDB replica set and Redis). No live Google, email or SMS service was
exercised.

## Confirmed sound

| Control | Where | Evidence |
|---|---|---|
| Refresh-token rotation with family revocation on reuse | `services/session.service.js` | Reused token revokes the whole family; grace window for concurrent refresh |
| Password reset token hashed, single-use, short-lived | `controllers/auth.controller.js` (`resetPassword`) | Hash stored, cleared on use, expiry checked |
| Reset revokes every existing session and access token | `resetPassword` | `tokensValidAfter` set and `revokeAllSessions` called; integration test "reset-password revokes an access token" |
| Change password and logout-all revoke access tokens | auth controller | Integration tests in `sessionRevocation.integration.test.js` |
| Forgot-password does not reveal whether an email exists | `forgotPassword` | Same generic response either way; mail is queued and never blocks the response |
| OTP attempts limited atomically | `verifyLoginOtp` | Conditional `$inc` with `otpAttempts < MAX`; prevents bursts past the limit |
| Login lockout | `login` | "Too many failed sign-in attempts" with remaining minutes |
| Rate limits on every auth route | `routes/auth.routes.js` | Separate limiters for register, login, OTP request, OTP verify, refresh, reset |
| Google ID token verified with audience check | `config/google.js`, `googleAuth` | `verifyIdToken` with the client ID; `email_verified` required (two code paths) |
| Socket.IO connections authenticated | `sockets/index.js` | Token verified, user must exist and be active, session must not be revoked |
| Reset link base URL falls back safely | `auth.controller.js` | `FRONTEND_URL`, then `CLIENT_URL`, then localhost. Documented in README |

## Fixed in this pass

- **Token value echoed into logs.** Rejected Google credentials were logged with the library's
  error message, which can contain the input (for example "Wrong number of segments in token: <value>").
  Both rejection logs now use `safeErrorReason()`, which keeps only the reason. Regression tests added
  (`src/utils/__tests__/safeErrorReason.unit.test.js`).

## Open or accepted

- The reset link carries the raw token in the query string. This is standard for emailed links. The
  token is single-use and short-lived, and the frontend clears it from the address bar after use.
  Accepted risk, but worth a note in the privacy policy review.
- Two Google sign-in code paths (`resolveGoogleAccount` and `googleAuth` for the OTP flow) duplicate
  the same `email_verified` check. Consolidating them is a refactor, not a security fix.
- The Render logs show Google rejections as `401`. That is correct behaviour and not a bug.
- OTP and reset limits depend on Redis or the in-process limiter. With several backend instances, the
  limiter store should be Redis (see README on Redis).
