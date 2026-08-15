import nodemailer from "nodemailer";

/**
 * ============================================================
 * EMAIL SERVICE — PHASE 10B
 * ============================================================
 *
 * The single place any controller sends an email through — mirrors
 * services/notification.service.js's role for in-app/socket
 * notifications (spec section 20: "Do not send emails directly from
 * controllers"). Controllers call the named helpers at the bottom of
 * this file; only this module talks to nodemailer/SMTP directly.
 *
 * CONFIGURATION (see backend/.env.example):
 *   EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASSWORD, EMAIL_FROM
 *
 * DEV FALLBACK:
 * If EMAIL_HOST/EMAIL_USER/EMAIL_PASSWORD are not configured (e.g.
 * local development without a real SMTP account), emails are logged
 * to the console instead of thrown as a hard failure. This mirrors
 * how config/env.js treats a missing JWT_SECRET in development: loud
 * warning, not a crash, so the rest of the auth flow (account
 * creation, OTP generation, etc.) can still be exercised locally.
 * Production behaviour is different — see `getTransporter()` below.
 * ============================================================
 */

let cachedTransporter;
let cachedTransporterKey;

function isEmailConfigured() {
  return Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);
}

/**
 * Lazily builds (and caches) the nodemailer transporter from current
 * env vars. Re-built if the relevant env vars change (mainly useful
 * for tests), cached otherwise so we don't reopen a new SMTP pool
 * connection per email.
 */
function getTransporter() {
  const key = `${process.env.EMAIL_HOST}:${process.env.EMAIL_PORT}:${process.env.EMAIL_USER}`;

  if (cachedTransporter && cachedTransporterKey === key) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: Number(process.env.EMAIL_PORT) === 465,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });
  cachedTransporterKey = key;

  return cachedTransporter;
}

/**
 * Sends a single email. Never throws for a missing SMTP config in
 * non-production (logs instead) so local/dev auth flows keep working
 * without real credentials; DOES throw in production so a controller
 * can decide how to respond (auth flows below deliberately swallow
 * this — see each helper's comment — so a slow/broken mail provider
 * can never turn into a leaked "this email exists" signal or a 500
 * that blocks account creation).
 */
export async function sendEmail({ to, subject, html, text }) {
  if (!isEmailConfigured()) {
    const message = "[EmailService] EMAIL_HOST/EMAIL_USER/EMAIL_PASSWORD not configured — logging email instead of sending.";
    if (process.env.NODE_ENV === "production") {
      console.error(message);
      throw new Error("Email service is not configured");
    }
    console.warn(message);
    console.warn(`[EmailService] To: ${to} | Subject: ${subject}\n${text || html}`);
    return { simulated: true };
  }

  const transporter = getTransporter();

  return transporter.sendMail({
    from: process.env.EMAIL_FROM || `"KaamSetu" <no-reply@kaamsetu.in>`,
    to,
    subject,
    html,
    text,
  });
}

// ============================================================
// TEMPLATES
// ============================================================
//
// Kept deliberately simple/inline (no template engine dependency —
// consistent with the rest of this project not introducing new
// libraries unnecessarily, spec section 32). Every template:
//   - carries KaamSetu branding (title/footer)
//   - states the expiry window explicitly
//   - includes a security warning for unrequested emails
//   - NEVER includes password, password hash, or internal user id
// ============================================================

function wrapTemplate({ heading, bodyHtml, footerNote }) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #0f172a;">KaamSetu</h2>
      <h3 style="color: #0f172a;">${heading}</h3>
      ${bodyHtml}
      <p style="font-size: 13px; color: #64748b; margin-top: 24px;">${footerNote}</p>
      <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">
        If you did not request this, you can safely ignore this email — no changes will be made to your account.
      </p>
    </div>
  `;
}

/**
 * Email-verification OTP. `expiresMinutes` is passed in by the
 * caller (auth.controller.js) rather than hardcoded here, so the
 * copy always matches whatever expiry was actually set on the user
 * document.
 */
export async function sendVerificationOtpEmail({ to, name, otp, expiresMinutes }) {
  const html = wrapTemplate({
    heading: "Verify your email address",
    bodyHtml: `
      <p>Hi ${name || "there"},</p>
      <p>Use the code below to verify your email address:</p>
      <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0f172a;">${otp}</p>
      <p>This code expires in <strong>${expiresMinutes} minutes</strong>.</p>
    `,
    footerNote: "For your security, never share this code with anyone, including KaamSetu staff.",
  });

  return sendEmail({
    to,
    subject: "Verify your KaamSetu email address",
    html,
    text: `Your KaamSetu email verification code is ${otp}. It expires in ${expiresMinutes} minutes.`,
  });
}

/**
 * Password-reset link. `resetUrl` is built by the caller from
 * FRONTEND_URL + the RAW (unhashed) token — this module never sees
 * or logs the hash/DB state, only what's needed to compose the email.
 */
export async function sendPasswordResetEmail({ to, name, resetUrl, expiresMinutes }) {
  const html = wrapTemplate({
    heading: "Reset your password",
    bodyHtml: `
      <p>Hi ${name || "there"},</p>
      <p>We received a request to reset your KaamSetu password. Click the button below to choose a new one:</p>
      <p>
        <a href="${resetUrl}" style="display: inline-block; padding: 10px 20px; background: #0f172a; color: #ffffff; text-decoration: none; border-radius: 6px;">
          Reset Password
        </a>
      </p>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all; font-size: 13px; color: #334155;">${resetUrl}</p>
      <p>This link expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.</p>
    `,
    footerNote: "If you didn't request a password reset, your account is still secure and no action is needed.",
  });

  return sendEmail({
    to,
    subject: "Reset your KaamSetu password",
    html,
    text: `Reset your KaamSetu password: ${resetUrl} (expires in ${expiresMinutes} minutes)`,
  });
}

export default { sendEmail, sendVerificationOtpEmail, sendPasswordResetEmail };
