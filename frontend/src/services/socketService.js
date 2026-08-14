import { io } from "socket.io-client";

/**
 * The backend serves Socket.IO on the same HTTP server as the REST API
 * (see backend/server.js + backend/src/sockets/index.js) — just without
 * the "/api/v1" prefix. Derive the socket origin from the existing API
 * base URL env var so there's only one place to configure the backend
 * host, unless VITE_SOCKET_URL is explicitly set.
 */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1";
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API_BASE_URL.replace(/\/api\/v1\/?$/, "");

let socket = null;

/**
 * Connects (or reuses) the single shared socket, authenticated with the
 * current JWT via the `auth: { token }` handshake payload — the same
 * token already used for REST calls (see services/api.js). Reconnection
 * is handled by socket.io-client itself (bounded backoff below), so we
 * never build a custom/manual reconnect loop.
 */
export function connectSocket(token) {
  if (socket && socket.auth?.token === token) {
    if (!socket.connected) socket.connect();
    return socket;
  }

  // Token changed (e.g. re-login as a different user) — tear down the
  // old connection before starting a fresh one so events never leak
  // across sessions/identities.
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket;
}
