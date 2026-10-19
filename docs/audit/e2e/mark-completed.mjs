// Synthetic test database only: marks the customer's newest booking completed so the review step can be tested.
const ROOT = process.env.BACKEND_ROOT || process.cwd(); // run with cwd = backend
const mongoose = (await import(`${ROOT}/node_modules/mongoose/index.js`)).default;
if (!/test/i.test(process.env.MONGO_TEST_URI || "")) throw new Error("MONGO_TEST_URI must name a test database");
await mongoose.connect(process.env.MONGO_TEST_URI);
const User = (await import(`${ROOT}/src/models/User.js`)).default;
const Booking = (await import(`${ROOT}/src/models/Booking.js`)).default;
const customer = await User.findOne({ email: "customer@ui.test.local" });
const b = await Booking.findOneAndUpdate({ user: customer._id, status: { $in: ["pending", "accepted", "cancelled"] } }, { $set: { status: "completed", price: 500, paymentStatus: "pending", completedAt: new Date() } }, { sort: { createdAt: -1 }, new: true });
console.log("COMPLETED", b ? String(b._id) : "none");
await mongoose.disconnect();
