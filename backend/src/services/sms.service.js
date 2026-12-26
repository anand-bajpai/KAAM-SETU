import logger from "../utils/logger.js";

export class SmsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SmsError";
    this.code = code;
  }
}

function provider() {
  return process.env.SMS_PROVIDER?.trim().toLowerCase();
}

export function isSmsConfigured() {
  if (provider() === "console") return process.env.NODE_ENV !== "production";
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from,
    TWILIO_MESSAGING_SERVICE_SID: service, SMS_OTP_TEMPLATE: template } = process.env;
  if (template && !template.includes("{code}")) return false;
  return provider() === "twilio" && /^AC[0-9a-f]{32}$/i.test(sid) && Boolean(token?.trim()) &&
    (service ? /^MG[0-9a-f]{32}$/i.test(service) : Boolean(from?.trim()));
}

// Only provider acceptance is known synchronously. Never log the payload,
// auth header, phone number, or provider response (which can echo the SMS).
export async function sendLoginOtpSms({ phone, code, expiresMinutes }) {
  if (!isSmsConfigured()) throw new SmsError("SMS_NOT_CONFIGURED", "SMS is not configured");
  if (provider() === "console") {
    logger.info("[sms:console] login code (development only, not sent)", { code, expiresMinutes });
    return { simulated: true };
  }

  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from,
    TWILIO_MESSAGING_SERVICE_SID: service } = process.env;
  const template = process.env.SMS_OTP_TEMPLATE || "Your KaamSetu code is {code}. Valid for {minutes} minutes. Do not share it.";
  const body = new URLSearchParams({
    To: phone,
    Body: template.replaceAll("{code}", code).replaceAll("{minutes}", String(expiresMinutes)),
    ...(service ? { MessagingServiceSid: service } : { From: from }),
  });
  try {
    const result = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + sid + "/Messages.json", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Basic " + Buffer.from(sid + ":" + token).toString("base64") },
      body,
    });
    const message = result.ok && await result.json();
    if (message?.sid && !message.error_code && !["failed", "undelivered", "canceled"].includes(message.status)) {
      return { simulated: false };
    }
  } catch {
    // Network errors and malformed responses are indistinguishable to callers.
  }
  throw new SmsError("SMS_DELIVERY_FAILED", "SMS provider did not accept the message");
}

export default { sendLoginOtpSms };
