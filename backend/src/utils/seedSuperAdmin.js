import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";

/**
 * One-time bootstrap script — creates the very first super_admin.
 * super_admin accounts can never be created through the API (see
 * auth.controller.js), so this script is the only way to get one.
 *
 * Usage:
 *   SUPER_ADMIN_NAME="Founder Name" \
 *   SUPER_ADMIN_EMAIL="founder@kaamsetu.in" \
 *   SUPER_ADMIN_PASSWORD="a-strong-password" \
 *   npm run seed:admin
 *
 * Safe to re-run: if a super_admin already exists with that email,
 * it exits without making changes instead of creating a duplicate.
 */
async function seedSuperAdmin() {
  const name = process.env.SUPER_ADMIN_NAME || "Super Admin";
  const email = (process.env.SUPER_ADMIN_EMAIL || "superadmin@kaamsetu.in").toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!password) {
    console.error(
      "[Seed] SUPER_ADMIN_PASSWORD is not set. Re-run with:\n" +
        "  SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... npm run seed:admin"
    );
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error("[Seed] MONGO_URI is not set in backend/.env — cannot seed without a database.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log("[Seed] Connected to MongoDB");

  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`[Seed] A user with email "${email}" already exists (role: ${existing.role}). Nothing to do.`);
    await mongoose.disconnect();
    return;
  }

  const superAdmin = await User.create({
    name,
    email,
    password,
    role: "super_admin",
    isActive: true,
  });

  console.log(`[Seed] super_admin created successfully: ${superAdmin.email}`);
  await mongoose.disconnect();
}

seedSuperAdmin()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[Seed] Failed:", error.message);
    process.exit(1);
  });
