import { AuthContext } from "./AuthContext";
import { useCallback, useEffect, useMemo, useState } from "react";
import { bookingSession, clearBookingDraft } from "../utils/bookingDraft";
import * as authService from "../services/authService";
import { refreshSession } from "../services/api";
import { getAccessToken, setAccessToken, subscribeToken, onSessionExpired } from "../services/tokenStore";

// Legacy key: access tokens used to live in localStorage (readable by any
// injected script). It is only READ once, to migrate an existing session,
// and is then deleted. Never written again.
const LEGACY_TOKEN_KEY = "kaamsetu_token";
// Non-secret hint that a refresh cookie probably exists, so anonymous
// visitors don't fire a pointless /auth/refresh on every page load.
const SESSION_HINT_KEY = "kaamsetu_session";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => getAccessToken());
  // true while we're restoring a session on first load
  const [loading, setLoading] = useState(true);

  // Keep React state in sync with the in-memory token (silent refreshes).
  useEffect(() => subscribeToken(setToken), []);

  const setSessionHint = (on) => {
    try {
      if (on) localStorage.setItem(SESSION_HINT_KEY, "1");
      else localStorage.removeItem(SESSION_HINT_KEY);
    } catch {
      /* storage unavailable (private mode) — refresh is then just attempted less often */
    }
  };

  // The API layer reports a definitively dead session (refresh failed).
  useEffect(
    () =>
      onSessionExpired(() => {
        setSessionHint(false);
        setUser(null);
      }),
    []
  );

  // Restore session on mount, in order: (1) one-time migration of a legacy
  // localStorage token, (2) the httpOnly refresh cookie. The backend stays
  // the source of truth for who the user is.
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      let legacy = null;
      let hinted = false;
      try {
        legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
        hinted = localStorage.getItem(SESSION_HINT_KEY) === "1";
        if (legacy) localStorage.removeItem(LEGACY_TOKEN_KEY);
      } catch {
        /* ignore */
      }

      try {
        if (legacy) {
          setAccessToken(legacy);
          try {
            const { user: me } = await authService.getMe();
            if (!cancelled) setUser(me);
            return;
          } catch {
            setAccessToken(null); // expired legacy token — fall through to the cookie
          }
        }

        if (legacy || hinted) {
          const { user: me } = await refreshSession();
          if (!cancelled) {
            setUser(me);
            setSessionHint(true);
          }
        }
      } catch (error) {
        if (cancelled) return;
        if ([401, 403].includes(error?.response?.status) && error.response.data?.code !== "REFRESH_IN_PROGRESS") {
          setSessionHint(false);
        }
        setAccessToken(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const { token: newToken, user: loggedInUser } = await authService.login(credentials);
    setAccessToken(newToken);
    setSessionHint(true);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  /** Completes an OTP sign-in (phone or Gmail). Same session handling as login(). */
  const loginWithOtp = useCallback(async (challengeId, code) => {
    const { token: newToken, user: otpUser } = await authService.verifyLoginOtp(challengeId, code);
    setAccessToken(newToken);
    setSessionHint(true);
    setUser(otpUser);
    return otpUser;
  }, []);

  const googleLogin = useCallback(async (credential) => {
    const { token: newToken, user: googleUser } = await authService.googleLogin(credential);
    setAccessToken(newToken);
    setSessionHint(true);
    setUser(googleUser);
    return googleUser;
  }, []);

  const register = useCallback(async (payload) => {
    const { token: newToken, user: newUser } = await authService.registerUser(payload);
    setAccessToken(newToken);
    setSessionHint(true);
    setUser(newUser);
    return newUser;
  }, []);

  const registerAsWorker = useCallback(async (payload) => {
    const { token: newToken, user: newUser } = await authService.registerWorker(payload);
    setAccessToken(newToken);
    setSessionHint(true);
    setUser(newUser);
    return newUser;
  }, []);

  const logout = useCallback(() => {
    // Revoke the server-side session (best effort), then clear local state.
    clearBookingDraft(bookingSession(), user?._id || user?.id);
    authService.logoutSession().catch(() => {});
    setAccessToken(null);
    setSessionHint(false);
    setUser(null);
  }, [user]);

  /**
   * Lets a screen (e.g. WorkerDashboard after toggling availability) merge
   * a freshly-returned user/worker document into context without a full
   * getMe() round trip. Does NOT touch the token — this is a local cache
   * update only, never a source of authorization truth.
   */
  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: !!user,
      loading,
      login,
      loginWithOtp,
      googleLogin,
      register,
      registerAsWorker,
      logout,
      setUser: updateUser,
    }),
    [user, token, loading, login, loginWithOtp, googleLogin, register, registerAsWorker, logout, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
