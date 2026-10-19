// Run from the backend directory of the project: node <this file>
const ROOT = process.env.BACKEND_ROOT || process.cwd();
const mongoose = (await import(`${ROOT}/node_modules/mongoose/index.js`)).default;
const User = (await import(`${ROOT}/src/models/User.js`)).default;
mongoose.set("autoIndex", false);
if (!/test/i.test(process.env.MONGO_TEST_URI || "")) throw new Error("Set MONGO_TEST_URI to a dedicated test database (name must contain \"test\").");
await mongoose.connect(process.env.MONGO_TEST_URI);
await mongoose.connection.db.dropDatabase();
const tag = Date.now();
const pw = process.env.E2E_PASSWORD;
if (!pw) throw new Error("Set E2E_PASSWORD (synthetic test password).");
const base = { phone: "", password: pw, isVerified: true };
await User.create({ ...base, name: "Ravi Kumar", email: "ravi@ui.test.local", role: "worker", workerProfile: {
  categories: ["electrician"], city: "Ghaziabad", verificationStatus: "approved", isAvailable: true, rating: 4.6, reviewCount: 4, completedJobs: 9,
  address: "SENTINEL-UI-ADDRESS 7 Hidden Lane", location: { type: "Point", coordinates: [77.43, 28.66] } } });
await User.create({ ...base, name: "Sunita Devi", email: "sunita@ui.test.local", role: "worker", workerProfile: {
  categories: ["plumber"], city: "Noida", verificationStatus: "approved", isAvailable: true, rating: 0, reviewCount: 0, completedJobs: 0 } });
await User.create({ ...base, name: "Pending Applicant", email: "pending@ui.test.local", role: "worker", workerProfile: {
  categories: ["painter"], city: "Ghaziabad", verificationStatus: "pending", isAvailable: false } });
await User.create({ ...base, name: "Test Customer", email: "customer@ui.test.local", role: "user" });
console.log("SEEDED", tag);
await mongoose.disconnect();
