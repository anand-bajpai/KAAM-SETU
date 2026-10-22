/**
 * Guard for the "no advertisements" rule. Scans the mobile customer flow's source
 * for promotional copy, ad-style markup and third-party ad hosts. A match fails
 * the test, so a sponsored banner cannot be added without a deliberate change here.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const FORBIDDEN = [
  /\bdiwali\b/i, /\bfestive\b/i, /\bfestival\b/i, /\btyohar\b/i,
  /\bbuy now\b/i, /\bnew launch\b/i, /\bsponsor(ed)?\b/i, /\badvert/i,
  /\binterstitial\b/i, /\bpop-?up ad\b/i, /\bflash sale\b/i, /\blowest price\b/i,
  /\brefer and get\b/i, /\bdiscount\b/i, /\bcoupon\b/i,
  /adsbygoogle/i, /googletag/i, /doubleclick/i, /\bgtag\(/i,
];

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sourceFiles(full);
    return /\.(jsx?|css)$/.test(name) ? [full] : [];
  });
}

/** Strip comments so the guard checks what users can see, not developer notes. */
function visibleText(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

test("the mobile customer flow contains no advertising copy or ad markup", () => {
  const hits = [];
  for (const file of sourceFiles(ROOT)) {
    const text = visibleText(readFileSync(file, "utf8"));
    for (const pattern of FORBIDDEN) {
      if (pattern.test(text)) hits.push(`${file.replace(ROOT, "src/mobile")} matches ${pattern}`);
    }
  }
  assert.deepEqual(hits, []);
});
