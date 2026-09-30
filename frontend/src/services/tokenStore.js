/**
 * In-memory access-token store.
 *
 * The short-lived access token is deliberately NOT persisted to
 * localStorage/sessionStorage (readable by any injected script). Sessions
 * survive reloads through the httpOnly refresh cookie instead — see
 * services/api.js#refreshSession and context/AuthContext.jsx.
 */
let accessToken = null;
const listeners = new Set();

export const getAccessToken = () => accessToken;

export const setAccessToken = (token) => {
  accessToken = token || null;
  listeners.forEach((listener) => listener(accessToken));
};

export const subscribeToken = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Fired when a refresh definitively fails (cookie missing/expired/revoked),
// so AuthContext can drop the user and route to login.
const expiredListeners = new Set();
export const onSessionExpired = (listener) => {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
};
export const emitSessionExpired = () => expiredListeners.forEach((listener) => listener());
