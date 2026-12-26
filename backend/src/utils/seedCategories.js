import "dotenv/config";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import User from "../models/User.js";
import Category from "../models/Category.js";
import Booking from "../models/Booking.js";
import { resolveAgainst } from "../services/categoryResolver.service.js";

/**
 * Seeds the canonical service categories and (optionally) migrates
 * existing free-text worker/booking categories onto their slugs.
 *
 * The slugs below deliberately match the ids the frontend has always
 * used (frontend/src/constants/index.js), so existing data keeps working.
 *
 *   npm run seed:categories                 # create missing categories only
 *   npm run migrate:categories              # DRY RUN — report what would change
 *   npm run migrate:categories -- --apply   # apply the normalization
 *
 * Safe to re-run: existing categories (matched by slug) are never
 * modified, and the migration only rewrites values that resolve to a
 * known category — anything unrecognized is reported and left untouched.
 */
export const DEFAULT_CATEGORIES = [
  { slug: "electrician", name: "Electrician" },
  { slug: "plumber", name: "Plumber" },
  { slug: "painter", name: "Painter" },
  { slug: "carpenter", name: "Carpenter" },
  { slug: "ac-repair", name: "AC Repair" },
  { slug: "mason", name: "Mason" },
  { slug: "interior", name: "Interior Design" },
  { slug: "cctv", name: "CCTV Install" },
  { slug: "cleaning", name: "Cleaning" },
];

async function seed() {
  const owner = await User.findOne({ role: "super_admin" }).select("_id");
  if (!owner) {
    throw new Error("No super_admin exists yet — run `npm run seed:admin` first (categories need a createdBy).");
  }
  let created = 0;
  for (const c of DEFAULT_CATEGORIES) {
    const exists = await Category.findOne({ $or: [{ slug: c.slug }, { name: c.name }] }).select("_id");
    if (exists) continue;
    await Category.create({ ...c, createdBy: owner._id });
    created += 1;
    console.log(`[Seed] created category "${c.slug}"`);
  }
  console.log(`[Seed] ${created} created, ${DEFAULT_CATEGORIES.length - created} already present.`);
}

async function migrate({ apply }) {
  const active = await Category.find({ isActive: true }).select("slug name").lean();
  if (active.length === 0) throw new Error("No active categories — run `npm run seed:categories` first.");

  const unknown = new Set();
  let workersChanged = 0;
  let bookingsChanged = 0;

  const workers = await User.find({ role: "worker", "workerProfile.categories.0": { $exists: true } }).select("workerProfile.categories");
  for (const w of workers) {
    const current = w.workerProfile.categories;
    const next = [];
    for (const raw of current) {
      const r = resolveAgainst([raw], active, { max: 1 });
      if (r.ok) { if (!next.includes(r.categories[0])) next.push(r.categories[0]); }
      else { unknown.add(raw); next.push(raw); } // keep unrecognized values untouched
    }
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      workersChanged += 1;
      if (apply) await User.updateOne({ _id: w._id }, { $set: { "workerProfile.categories": next } });
    }
  }

  const distinct = await Booking.distinct("category");
  for (const raw of distinct) {
    const r = resolveAgainst([raw], active, { max: 1 });
    if (!r.ok) { unknown.add(raw); continue; }
    if (r.categories[0] === raw) continue;
    const count = await Booking.countDocuments({ category: raw });
    bookingsChanged += count;
    if (apply) await Booking.updateMany({ category: raw }, { $set: { category: r.categories[0] } });
  }

  console.log(`[Migrate] ${apply ? "APPLIED" : "DRY RUN"}: ${workersChanged} worker(s), ${bookingsChanged} booking(s) ${apply ? "updated" : "would be updated"}.`);
  if (unknown.size) console.log(`[Migrate] Unrecognized values left untouched: ${[...unknown].join(", ")}`);
}

async function main() {
  if (!process.env.MONGO_URI) {
    console.error("[Seed] MONGO_URI is not set in backend/.env — cannot run without a database.");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  try {
    if (process.argv.includes("--migrate")) await migrate({ apply: process.argv.includes("--apply") });
    else await seed();
  } finally {
    await mongoose.disconnect();
  }
}

// Only run when executed directly (keeps DEFAULT_CATEGORIES importable in tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(() => process.exit(0)).catch((e) => { console.error("[Seed] failed:", e.message); process.exit(1); });
}
