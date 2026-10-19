import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
// CHROME_PATH: path to a Chromium binary. Default: the one @sparticuz/chromium extracts.
const args = (await chromium.args).filter((a) => !a.startsWith("--headless") && a !== "--single-process");
const CHROME = process.env.CHROME_PATH || (await chromium.executablePath());
const APP = process.env.APP_URL || "http://127.0.0.1:4173";
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [...args, "--headless=new"] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};
try {
  await page.goto(`${APP}/login`, { waitUntil: "networkidle0", timeout: 45000 });
  await page.type('input[name="identifier"]', process.env.E2E_EMAIL || "customer@ui.test.local");
  await page.type('input[name="password"]', process.env.E2E_PASSWORD);
  await Promise.all([page.click('button[type="submit"]'), page.waitForNavigation({ waitUntil: "networkidle0", timeout: 30000 }).catch(() => null)]);
  await sleep(1500);
  out.afterLoginPath = new URL(page.url()).pathname;
  await page.goto(`${APP}/user/dashboard`, { waitUntil: "networkidle0", timeout: 45000 });
  await sleep(1500);
  out.dashboardPath = new URL(page.url()).pathname;
  const tabClicked = await page.evaluate(() => {
    const el = [...document.querySelectorAll("button, a, [role=tab]")].find((b) => /book a service/i.test(b.innerText || ""));
    if (el) { el.click(); return true; }
    return false;
  });
  out.tabClicked = tabClicked;
  await sleep(1200);
  out.descriptionFieldFound = !!(await page.$('textarea[name="description"]'));
  if (out.descriptionFieldFound) {
    await page.type('textarea[name="description"]', "Ceiling fan wobbles at high speed");
    await page.type('input[name="address"]', "Flat 4B, Sector 12, near the park");
    await page.type('input[name="city"]', "Ghaziabad");
    await sleep(500);
    out.storedBeforeReload = await page.evaluate(() => sessionStorage.getItem("kaamsetu.bookingDraft.v1"));
    await page.reload({ waitUntil: "networkidle0", timeout: 45000 });
    await sleep(1500);
    out.restoredAfterReload = await page.evaluate(() => ({
      description: document.querySelector('textarea[name="description"]')?.value ?? null,
      address: document.querySelector('input[name="address"]')?.value ?? null,
      city: document.querySelector('input[name="city"]')?.value ?? null,
    }));
    out.draftHasNoIdentifiers = out.storedBeforeReload ? !/workerId|token|password/i.test(out.storedBeforeReload) : null;
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await page.evaluate((d) => {
      const input = document.querySelector('input[name="scheduledDate"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, d);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, tomorrow);
    await sleep(400);
    await page.evaluate(() => document.querySelector('textarea[name="description"]').form.querySelector('button[type="submit"]').click());
    await sleep(3500);
    out.bookingMessage = await page.evaluate(() => document.body.innerText.match(/Booking created[^\n]*|Could not create booking[^\n]*|[^\n]*required[^\n]*/i)?.[0] ?? null);
    out.draftAfterSuccess = await page.evaluate(() => sessionStorage.getItem("kaamsetu.bookingDraft.v1"));
    out.descriptionAfterSuccess = await page.evaluate(() => document.querySelector('textarea[name="description"]')?.value ?? null);
  }
} catch (e) {
  out.error = String(e.message).slice(0, 300);
  await page.screenshot({ path: process.env.OUT_DIR + "/draft-error.png" });
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
