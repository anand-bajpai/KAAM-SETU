import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

// Each test file owns its database, including teardown. Never drop the database
// named in MONGO_TEST_URI or let parallel files erase one another's fixtures.
export async function connectTestDatabase(uri) {
  const name = new URL(uri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.slice(1);
  if (!/test/i.test(name)) throw new Error("MONGO_TEST_URI must name a dedicated test database");
  const dbName = "kaamsetu_test_" + randomUUID().replaceAll("-", "");
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  if (mongoose.connection.name !== dbName) {
    await mongoose.disconnect();
    throw new Error("Could not isolate the integration test database");
  }
}
