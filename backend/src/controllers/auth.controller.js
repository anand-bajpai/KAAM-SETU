import jwt from "jsonwebtoken";
import User from "../models/User.js";

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });
}

function sendAuthResponse(res, statusCode, user) {
  const token = signToken(user);
  res.status(statusCode).json({ success: true, token, user });
}

/**
 * POST /api/v1/auth/register
 * Public self-registration. Always creates a "user" (customer) account —
 * "worker" onboarding has its own endpoint below, and "admin"/"super_admin"
 * accounts can only be created by someone already above them (see
 * createStaff), never through open registration.
 */
export async function register(req, res, next) {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: "name, email and password are required" });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: "An account with this email already exists" });
    }

    const user = await User.create({ name, email, phone, password, role: "user" });
    sendAuthResponse(res, 201, user);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/register-worker
 * Public self-registration for service providers. Same idea as `register`
 * but forces role="worker" and accepts worker-specific fields.
 */
export async function registerWorker(req, res, next) {
  try {
    const { name, email, phone, password, categories, city } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: "name, email and password are required" });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: "An account with this email already exists" });
    }

    const user = await User.create({
      name,
      email,
      phone,
      password,
      role: "worker",
      workerProfile: { categories: categories || [], city, isVerified: false },
    });

    sendAuthResponse(res, 201, user);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/login
 * Works for every role — the token's `role` claim is what the frontend
 * and `authorize()` middleware use afterwards to branch behaviour.
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: "email and password are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select("+password");
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    sendAuthResponse(res, 200, user);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/auth/me
 * Requires `protect` middleware. Returns the logged-in user's own profile.
 */
export async function getMe(req, res) {
  res.status(200).json({ success: true, user: req.user });
}

/**
 * POST /api/v1/auth/staff
 * Requires `protect` + `authorize("admin")` (super_admin always passes).
 * This is how admin/super_admin accounts get created — never via public
 * registration. An admin can only create "worker" or "user" staff moves
 * are handled elsewhere; only a super_admin can create another "admin".
 */
export async function createStaff(req, res, next) {
  try {
    const { name, email, phone, password, role, managedCities, permissions } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ success: false, message: "name, email, password and role are required" });
    }

    if (role === "super_admin") {
      return res.status(403).json({ success: false, message: "super_admin accounts cannot be created via API" });
    }

    if (role === "admin" && req.user.role !== "super_admin") {
      return res.status(403).json({ success: false, message: "Only a super_admin can create admin accounts" });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: "An account with this email already exists" });
    }

    const user = await User.create({
      name,
      email,
      phone,
      password,
      role,
      createdBy: req.user._id,
      adminProfile: role === "admin" ? { managedCities: managedCities || [], permissions: permissions || [] } : undefined,
    });

    res.status(201).json({ success: true, user });
  } catch (error) {
    next(error);
  }
}
