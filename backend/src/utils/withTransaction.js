import mongoose from "mongoose";

/**
 * Runs `fn(session)` inside a MongoDB transaction so the Payment write
 * and the Booking write it's paired with (see section 19 — "Database
 * Consistency" — of the Phase 5A spec) either both land or neither does.
 *
 * Falls back to running `fn(null)` without a session if the connected
 * MongoDB deployment doesn't support transactions (a standalone
 * mongod, common in local dev, throws "Transaction numbers are only
 * allowed on a replica set member or mongos"). This keeps local dev
 * working without silently pretending atomicity exists where it can't
 * — the fallback path just does the two writes sequentially.
 */
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    try {
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } catch (error) {
      const unsupported =
        error?.code === 20 ||
        /Transaction numbers are only allowed on a replica set member or mongos/i.test(
          error?.message || ""
        ) ||
        /Transactions are not supported/i.test(error?.message || "");

      if (!unsupported) throw error;

      // Standalone MongoDB — no replica set, no transactions. Run the
      // same function without a session as a best-effort fallback.
      return await fn(null);
    }
  } finally {
    await session.endSession();
  }
}

export default withTransaction;
