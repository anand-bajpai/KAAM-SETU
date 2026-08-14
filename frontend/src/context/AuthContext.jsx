import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as authService from "../services/authService";

const TOKEN_KEY = "kaamsetu_token"; // matches the key services/api.js already reads

const AuthContext = createContext(null);

/**
 * Maps a role to its dashboard route. Kept in one place so routing
 * decisions (post-login redirect, ProtectedRoute fallback, etc.) never
 * drift out of sync with each other.
 */
export const ROLE_DASHBOARD_PATH = {
  super_admin: "/super-admin/dashboard",
  admin: "/admin/dashboard",
  worker: "/worker/dashboard",
  user: "/user/dashboard",
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  // true while we're restoring a session from a stored token on first load
  const [loading, setLoading] = useState(true);

  const persistToken = (value) => {
    if (value) {
      localStorage.setItem(TOKEN_KEY, value);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    setToken(value);
  };

  // Restore session on mount: if a token exists, ask the backend who it
  // belongs to instead of trusting whatever was last stored locally.
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      const storedToken = localStorage.getItem(TOKEN_KEY);
      if (!storedToken) {
        setLoading(false);
        return;
      }

      try {
        const { user: me } = await authService.getMe();
        if (!cancelled) setUser(me);
      } catch {
        // Token invalid/expired — backend is the source of truth, so drop it.
        if (!cancelled) persistToken(null);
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
    persistToken(newToken);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (payload) => {
    const { token: newToken, user: newUser } = await authService.registerUser(payload);
    persistToken(newToken);
    setUser(newUser);
    return newUser;
  }, []);

  const registerAsWorker = useCallback(async (payload) => {
    const { token: newToken, user: newUser } = await authService.registerWorker(payload);
    persistToken(newToken);
    setUser(newUser);
    return newUser;
  }, []);

  const logout = useCallback(() => {
    persistToken(null);
    setUser(null);
  }, []);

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
      register,
      registerAsWorker,
      logout,
      setUser: updateUser,
    }),
    [user, token, loading, login, register, registerAsWorker, logout, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
