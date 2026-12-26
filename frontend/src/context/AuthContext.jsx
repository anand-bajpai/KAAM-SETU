import { createContext, useContext } from "react";

export const AuthContext = createContext(null);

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

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
