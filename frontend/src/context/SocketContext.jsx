import { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { connectSocket, disconnectSocket } from "../services/socketService";

const SocketContext = createContext(null);

/**
 * Connects/disconnects the shared Socket.IO connection in lockstep with
 * AuthContext — reuses the exact same JWT AuthContext already manages
 * (see services/api.js interceptor for the REST-side equivalent), so
 * there is no separate/parallel auth flow for real-time.
 */
export function SocketProvider({ children }) {
  const { token, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      disconnectSocket();
      setSocket(null);
      setConnected(false);
      return undefined;
    }

    const s = connectSocket(token);
    setSocket(s);
    setConnected(s.connected);

    const handleConnect = () => setConnected(true);
    const handleDisconnect = () => setConnected(false);
    const handleConnectError = (err) => {
      // Expected/benign on an expired or invalid token — AuthContext will
      // drop the token on its own next getMe() failure. Just log for now.
      // eslint-disable-next-line no-console
      console.warn("[Socket.IO] connect_error:", err?.message);
      setConnected(false);
    };

    s.on("connect", handleConnect);
    s.on("disconnect", handleDisconnect);
    s.on("connect_error", handleConnectError);

    return () => {
      s.off("connect", handleConnect);
      s.off("disconnect", handleDisconnect);
      s.off("connect_error", handleConnectError);
    };
  }, [token, isAuthenticated]);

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
