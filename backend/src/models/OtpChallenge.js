import mongoose from "mongoose";

/**
 * A one-time login code, waiting to be entered.
 *
 * kind "phone":  the code was texted to `target` (a +91 mobile number).
 * kind "google": Google confirmed `target` (a Gmail address) and the code was
 *                emailed there. `googleId` and `googleName` come from Google's
 *                verified ID token and are used only if the code is entered.
 *
 * Only a salted SHA-256 hash of the code is stored. Documents expire on their
 * own (TTL index), and a code is single-use: it is deleted on successful verify.
 */
export const OTP_CHALLENGE_KINDS = ["phone", "google"];

const otpChallengeSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: OTP_CHALLENGE_KINDS, required: true },
    target: { type: String, required: true, trim: true },
    codeHash: { type: String, required: true, select: false },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    googleId: { type: String, default: undefined },
    googleName: { type: String, default: "" },
  },
  { timestamps: true }
);

otpChallengeSchema.index({ kind: 1, target: 1, lastSentAt: -1 });

export default mongoose.model("OtpChallenge", otpChallengeSchema);
