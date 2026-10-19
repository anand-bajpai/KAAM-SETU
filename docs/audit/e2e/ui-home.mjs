import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
// CHROME_PATH: path to a Chromium binary. Default: the one @sparticuz/chromium extracts.
const args = (await chromium.args).filter((a) => !a.startsWith("--headless") && a !== "--single-process");
const CHROME = process.env.CHROME_PATH || (await chromium.executablePath());
const APP = process.env.APP_URL || "http://127.0.0.1:4173";
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [...args, "--headless=new"] });
const results = { desktop: {}, mobile: {} };
const FORBIDDEN = ["50,000", "background verified", "background-checked", "Background Checked", "warranty", "Warranty", "30 minutes", "30-minute", "24/7", "120+", "Trusted by", "police", "Priya", "Arjun", "SENTINEL", "real time"];
for (const [label, viewport] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const consoleErrors = []; const pageErrors = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => pageErrors.push(String(e.message).slice(0, 160)));
  await page.goto(`${APP}/`, { waitUntil: "networkidle0", timeout: 45000 });
  await new Promise((r) => setTimeout(r, 1200));
  const text = await page.evaluate(() => document.body.innerText);
  results[label].forbiddenFound = FORBIDDEN.filter((f) => text.includes(f));
  results[label].realWorkersShown = ["Ravi Kumar", "Sunita Devi"].filter((n) => text.includes(n));
  results[label].pendingShown = text.includes("Pending Applicant");
  results[label].featuredHeading = text.includes("Approved professionals on KaamSetu");
  results[label].consoleErrors = consoleErrors.slice(0, 5);
  results[label].pageErrors = pageErrors.slice(0, 5);
  results[label].overflowX = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  await page.evaluate(() => document.querySelector("#featured-workers")?.scrollIntoView());
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: `${process.env.OUT_DIR}/home-${label}-featured.png` });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(results, null, 2));
