import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";

async function resetSuperAdminPassword() {
  const email = (process.env.SUPER_ADMIN_EMAIL || "admin@kaamsetu.com").toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!password) {
    console.error("[Reset] SUPER_ADMIN_PASSWORD is not set in backend/.env");
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error("[Reset] MONGO_URI is not set in backend/.env");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log("[Reset] Connected to MongoDB");

  const user = await User.findOne({ email });

  if (!user) {
    console.error(`[Reset] No user found with email "${email}"`);
    await mongoose.disconnect();
    process.exit(1);
  }

  if (user.role !== "super_admin") {
    console.error(`[Reset] User exists but role is "${user.role}", not "super_admin".`);
    await mongoose.disconnect();
    process.exit(1);
  }

  user.password = password;
  await user.save();

  console.log(`[Reset] Super Admin password updated successfully for ${email}`);

  await mongoose.disconnect();
}

resetSuperAdminPassword()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[Reset] Failed:", error.message);
    process.exit(1);
  });