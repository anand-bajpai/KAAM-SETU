import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { isSmsConfigured, sendLoginOtpSms } from "../sms.service.js";

const original = { ...process.env };
afterEach(() => { process.env = { ...original }; });
const input = { phone: "+919000000001", code: "012345", expiresMinutes: 5 };
function configure() {
  Object.assign(process.env, { SMS_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC" + "a".repeat(32),
    TWILIO_AUTH_TOKEN: "test-only", TWILIO_MESSAGING_SERVICE_SID: "MG" + "b".repeat(32),
    SMS_OTP_TEMPLATE: "Login {code} for {minutes} min" });
}

test("production never advertises simulated or incomplete SMS delivery", async () => {
  process.env.NODE_ENV = "production";
  process.env.SMS_PROVIDER = "console";
  assert.equal(isSmsConfigured(), false);
  await assert.rejects(sendLoginOtpSms(input), { code: "SMS_NOT_CONFIGURED" });
  configure();
  process.env.SMS_OTP_TEMPLATE = "No code placeholder";
  assert.equal(isSmsConfigured(), false);
  configure();
  delete process.env.TWILIO_AUTH_TOKEN;
  assert.equal(isSmsConfigured(), false);
});

test("Twilio sends the six-digit code through the configured messaging service", async t => {
  configure();
  const post = t.mock.method(globalThis, "fetch", async () => Response.json({ sid: "SM-test", status: "queued" }));
  assert.deepEqual(await sendLoginOtpSms(input), { simulated: false });
  const [url, request] = post.mock.calls[0].arguments;
  assert.equal(new URL(url).hostname, "api.twilio.com");
  assert.equal(request.method, "POST");
  assert.equal(request.body.get("To"), input.phone);
  assert.equal(request.body.get("Body"), "Login 012345 for 5 min");
  assert.equal(request.body.get("MessagingServiceSid"), process.env.TWILIO_MESSAGING_SERVICE_SID);
});

test("an SMS rejection never reports success or returns provider content", async t => {
  configure();
  t.mock.method(globalThis, "fetch", async () => Response.json(input, { status: 403 }));
  await assert.rejects(sendLoginOtpSms(input), { code: "SMS_DELIVERY_FAILED", message: "SMS provider did not accept the message" });
});
