import { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { connectSocket, disconnectSocket } from "../services/socketService";
import { refreshSession } from "../services/api";

const SocketContext = createContext(null);

/**
 * Connects/disconnects the shared Socket.IO connection in lockstep with
 * AuthContext — reuses the exact same JWT AuthContext already manages
 * (see services/api.js interceptor for the REST-side equivalent), so
 * there is no separate/parallel auth flow for real-time.
 */
export function SocketProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const userId = user?._id || user?.id;
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      disconnectSocket();
      setSocket(null);
      setConnected(false);
      return undefined;
    }

    const s = connectSocket(userId);
    setSocket(s);
    setConnected(s.connected);

    const handleConnect = () => setConnected(true);
    const handleDisconnect = () => setConnected(false);
    const handleConnectError = (err) => {
      setConnected(false);
      // Expired access token: renew it via the refresh cookie, then retry.
      // If the session is truly gone, the API layer signs the user out.
      if (/expired|invalid/i.test(err?.message || "")) {
        refreshSession()
          .then(() => s.connect())
          .catch(() => {});
      }
    };

    s.on("connect", handleConnect);
    s.on("disconnect", handleDisconnect);
    s.on("connect_error", handleConnectError);

    return () => {
      s.off("connect", handleConnect);
      s.off("disconnect", handleDisconnect);
      s.off("connect_error", handleConnectError);
    };
  }, [userId, isAuthenticated]);

  // Belt-and-braces: fully tear down if the provider itself unmounts.
  useEffect(() => {
    return () => disconnectSocket();
  }, []);

  return <SocketContext.Provider value={{ socket, connected }}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return ctx;
}
