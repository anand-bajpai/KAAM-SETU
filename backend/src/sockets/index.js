import { Server } from "socket.io";

/**
 * Initializes Socket.IO on top of the existing HTTP server.
 * Not consumed by any feature yet — this is scaffolding for future
 * real-time worker tracking, live chat, and booking status updates.
 *
 * Usage (in server.js):
 *   import { initSocket } from "./src/sockets/index.js";
 *   const io = initSocket(httpServer);
 */
export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5173",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    console.log(`[Socket.IO] Client connected: ${socket.id}`);

    // Example future event — worker location updates for live tracking
    socket.on("worker:location:update", (payload) => {
      // Broadcast to the relevant booking room once bookings exist
      socket.broadcast.emit("worker:location:update", payload);
    });

    socket.on("disconnect", () => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}

export default initSocket;
