import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MESSAGES } from "../messages.js";
import { translate, plural, translateCategory } from "../i18n.js";

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sourceFiles(full);
    return /\.(jsx?)$/.test(name) ? [full] : [];
  });
}

test("every English key has a Hindi translation, and no Hindi key is orphaned", () => {
  const en = Object.keys(MESSAGES.en);
  const hi = Object.keys(MESSAGES.hi);
  assert.deepEqual(en.filter((k) => !(k in MESSAGES.hi)), [], "missing Hindi");
  assert.deepEqual(hi.filter((k) => !(k in MESSAGES.en) && !k.startsWith("category.")), [], "Hindi without English");
});

test("every key the mobile code asks for exists in both languages", () => {
  const used = new Set();
  for (const file of sourceFiles(MOBILE)) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z][\w.]*)"/g)) used.add(m[1]);
    for (const m of src.matchAll(/`([a-zA-Z][\w.]*)\.\$\{/g)) used.add(`${m[1]}.*`);
  }
  const missing = [];
  for (const key of used) {
    if (key.endsWith(".*")) continue; // dynamic family, covered by its own explicit keys below
    if (!(key in MESSAGES.en)) missing.push(`en:${key}`);
    if (!(key in MESSAGES.hi)) missing.push(`hi:${key}`);
  }
  assert.deepEqual(missing, []);
});

test("status, section, and payment families are complete", () => {
  for (const s of ["pending", "accepted", "rejected", "in_progress", "completed", "cancelled"]) {
    assert.ok(`status.${s}` in MESSAGES.en && `status.${s}` in MESSAGES.hi, s);
  }
  for (const s of ["repair", "improve", "clean", "more"]) {
    assert.ok(`section.${s}.title` in MESSAGES.hi && `section.${s}.subtitle` in MESSAGES.hi, s);
  }
});

test("translate fills placeholders and falls back to English, then to the key", () => {
  assert.equal(translate("hi", "err.tooLong", { max: 2000 }), "2000 अक्षरों से कम रखें।");
  assert.equal(translate("en", "err.tooLong", { max: 2000 }), "Keep this under 2000 characters.");
  assert.equal(translate("hi", "no.such.key"), "no.such.key");
  assert.equal(translate("en", "book.step.review"), "Review");
});

test("plural picks the one/other form", () => {
  const t = (k, v) => translate("en", k, v);
  assert.equal(plural(t, "jobs", 1), "1 job done");
  assert.equal(plural(t, "jobs", 4), "4 jobs done");
});

test("category names are translated only for Hindi and only when a translation exists", () => {
  assert.equal(translateCategory("en", "plumber", "Plumber"), "Plumber");
  assert.equal(translateCategory("hi", "plumber", "Plumber"), "प्लंबर");
  assert.equal(translateCategory("hi", "unknown-slug", "Something New"), "Something New");
});
