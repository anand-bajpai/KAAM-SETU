import mongoose from "mongoose";

/**
 * Establishes the MongoDB connection using Mongoose.
 * Call once from server.js on boot. Exits the process on failure
 * so orchestration tools (PM2, Docker, k8s) can restart cleanly.
 */
export async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri) {
    console.warn(
      "[DB] MONGO_URI is not set — skipping database connection. Add it to backend/.env when ready."
    );
    return;
  }

  try {
    await mongoose.connect(uri);
    console.log("[DB] MongoDB connected successfully");
  } catch (error) {
    console.error("[DB] MongoDB connection failed:", error.message);
    process.exit(1);
  }
}

export default connectDB;
