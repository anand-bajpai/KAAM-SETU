import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
const CHROME = process.env.CHROME_PATH || (await chromium.executablePath());
const API = process.env.API_URL || "http://127.0.0.1:5055/api/v1", APP = process.env.APP_URL || "http://127.0.0.1:4173";
const PW = process.env.E2E_PASSWORD;
if (!PW) throw new Error("Set E2E_PASSWORD (the synthetic password used by seed-ui.mjs).");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (res) => { const t = await res.text(); return t ? JSON.parse(t) : null; };

// Synthetic customer: log in via API, create one booking the same way the form does.
const login = await j(await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "customer@ui.test.local", password: PW }) }));
const token = login.token;
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const created = await j(await fetch(`${API}/bookings`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ category: "electrician", description: "Socket sparks when plugging in", address: "Flat 9A, Sector 4", city: "Ghaziabad", scheduledDate: tomorrow, scheduledTime: "11:00" }) }));
const bookingId = created?.booking?._id;
const search = await j(await fetch(`${API}/workers/search?city=Ghaziabad&sort=rating&limit=10`));
const raviId = search.workers.find((w) => w.name === "Ravi Kumar")?.id;

const args = (await chromium.args).filter((a) => !a.startsWith("--headless") && a !== "--single-process");
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [...args, "--headless=new"] });
// Synthetic sentinel values from seed-ui.mjs. A match means a private value reached the page.
const SENTINEL = ["SENTINEL-UI-ADDRESS", "Hidden Lane", "77.43", "28.66"];
const out = { bookingCreated: Boolean(bookingId), raviId: Boolean(raviId) };
const check = async (page, label) => {
  const text = await page.evaluate(() => document.body.innerText);
  out[label] = { leaked: SENTINEL.filter((s) => text.includes(s)), errors: await page.evaluate(() => [...document.querySelectorAll("[role=alert]")].map((e) => e.innerText.slice(0, 120))) };
  return text;
};
const newPage = async (vp) => { const p = await browser.newPage(); await p.setViewport(vp); p.on("pageerror", (e) => { (out.pageErrors ||= []).push(String(e.message).slice(0, 120)); }); return p; };

// 1) Search page, desktop
let page = await newPage({ width: 1280, height: 900 });
await page.goto(`${APP}/workers/search?city=Ghaziabad`, { waitUntil: "networkidle0", timeout: 45000 }); await sleep(1200);
let text = await check(page, "searchDesktop");
out.searchDesktop.showsRavi = text.includes("Ravi Kumar");
out.searchDesktop.hidesPending = !text.includes("Pending Applicant");
out.searchDesktop.hasSearchControls = await page.evaluate(() => document.querySelectorAll("input, select").length);
await page.screenshot({ path: `${process.env.OUT_DIR}/search-desktop.png` });
// 2) Search with no matches
await page.goto(`${APP}/workers/search?q=painter&city=Noida`, { waitUntil: "networkidle0", timeout: 45000 }); await sleep(1200);
text = await page.evaluate(() => document.body.innerText);
out.searchNoMatches = { hasEmptyMessage: /No available workers found/.test(text), snippet: (text.match(/[^\n]*No available workers found[^\n]*/) || [null])[0] };
await page.close();
// 3) Search page, mobile
page = await newPage({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto(`${APP}/workers/search?city=Ghaziabad`, { waitUntil: "networkidle0", timeout: 45000 }); await sleep(1000);
out.searchMobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
await page.screenshot({ path: `${process.env.OUT_DIR}/search-mobile.png` });
await page.close();
// 4) Public worker profile
if (raviId) {
  page = await newPage({ width: 1280, height: 900 });
  await page.goto(`${APP}/workers/${raviId}`, { waitUntil: "networkidle0", timeout: 45000 }); await sleep(1200);
  text = await check(page, "profile");
  out.profile.showsName = text.includes("Ravi Kumar");
  out.profile.showsRating = text.includes("4.6");
  // KNOWN LOCAL LIMIT: the profile endpoint aggregates ratings with $avg, which the local MongoDB stand-in
  // does not implement (HTTP 500). showsName=false here is expected in that environment, not a product defect.
  await page.screenshot({ path: `${process.env.OUT_DIR}/profile-desktop.png` });
  await page.close();
}
// 5) Booking details for the logged-in customer
if (bookingId) {
  page = await newPage({ width: 1280, height: 900 });
  await page.goto(`${APP}/login`, { waitUntil: "networkidle0", timeout: 45000 });
  await page.type('input[name="identifier"]', "customer@ui.test.local");
  await page.type('input[name="password"]', PW);
  await Promise.all([page.click('button[type="submit"]'), page.waitForNavigation({ waitUntil: "networkidle0", timeout: 30000 }).catch(() => null)]);
  await page.goto(`${APP}/bookings/${bookingId}`, { waitUntil: "networkidle0", timeout: 45000 }); await sleep(1500);
  text = await check(page, "bookingDetails");
  out.bookingDetails.showsStatus = /pending|requested|awaiting/i.test(text);
  out.bookingDetails.actions = await page.evaluate(() => [...document.querySelectorAll("button, a")].map((b) => b.innerText.trim()).filter((t) => /cancel|review|complaint|pay|reschedule|approve/i.test(t)));
  out.bookingDetails.addressShown = text.includes("Flat 9A");
  await page.screenshot({ path: `${process.env.OUT_DIR}/booking-details-desktop.png` });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
