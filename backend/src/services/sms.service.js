import logger from "../utils/logger.js";

/**
 * SMS delivery for login codes.
 *
 * SMS_PROVIDER selects the sender:
 *   - unset          -> not configured. Sending fails with SMS_NOT_CONFIGURED,
 *                       so the app says "can't send codes right now" instead of
 *                       pretending a code went out.
 *   - "console"      -> development only. The code is written to the server log
 *                       and never sent. Refused in production.
 *   - any other name -> a real provider. Wire it in `sendThroughProvider` below.
 *
 * Indian SMS needs a DLT-registered sender ID and template before messages
 * are delivered. That registration belongs to whichever provider is chosen.
 */
const PROVIDER = (process.env.SMS_PROVIDER || "").trim().toLowerCase();

export class SmsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SmsError";
    this.code = code;
  }
}

async function sendThroughProvider({ provider }) {
  throw new SmsError("SMS_PROVIDER_NOT_IMPLEMENTED", `SMS provider "${provider}" is set but not wired up in sms.service.js`);
}

/** Sends a login code to a +91 mobile number. Throws SmsError if it cannot be delivered. */
export async function sendLoginOtpSms({ phone, code, expiresMinutes }) {
  if (!PROVIDER) {
    logger.error("SMS is not configured; login code was not sent", { phone: maskForLog(phone) });
    throw new SmsError("SMS_NOT_CONFIGURED", "SMS is not configured");
  }

  if (PROVIDER === "console") {
    if (process.env.NODE_ENV === "production") {
      throw new SmsError("SMS_NOT_CONFIGURED", "SMS_PROVIDER=console is not allowed in production");
    }
    logger.info("[sms:console] login code (development only, not sent)", { phone, code, expiresMinutes });
    return { simulated: true };
  }

  return sendThroughProvider({ provider: PROVIDER, phone, code, expiresMinutes });
}

function maskForLog(phone = "") {
  return phone.replace(/\d(?=\d{4})/g, "•");
}

export default { sendLoginOtpSms };
