const ROOT = process.env.BACKEND_ROOT || process.cwd(); // run with cwd = backend
const mongoose = (await import(`${ROOT}/node_modules/mongoose/index.js`)).default;
if (!/test/i.test(process.env.MONGO_TEST_URI || "")) throw new Error("MONGO_TEST_URI must name a test database");
await mongoose.connect(process.env.MONGO_TEST_URI);
const User = (await import(`${ROOT}/src/models/User.js`)).default;
const Notification = (await import(`${ROOT}/src/models/Notification.js`)).default;
const c = await User.findOne({ email: "customer@ui.test.local" });
await Notification.deleteMany({ recipient: c._id });
console.log("CLEARED", await Notification.countDocuments({ recipient: c._id }));
await mongoose.disconnect();
