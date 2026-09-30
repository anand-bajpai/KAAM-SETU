import mongoose from "mongoose";

/**
 * Server-side record of an issued refresh token. Only sha256(token) is
 * stored — the raw value exists solely in the client's httpOnly cookie.
 *
 * Tokens rotate on every use: the presented token is revoked and a new one
 * (same `family`) is issued. Presenting an already-revoked token outside the
 * short grace window is treated as theft and revokes the whole family.
 */
const refreshTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: null },
    createdByIp: { type: String },
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: true }
);

// MongoDB removes expired documents automatically.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("RefreshToken", refreshTokenSchema);
