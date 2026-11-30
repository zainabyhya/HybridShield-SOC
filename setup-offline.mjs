#!/usr/bin/env node
/**
 * HybridShield: make the app run with NO internet, even on the very first visit.
 *
 * Run ONCE, with internet, from the project folder:      node setup-offline.mjs      (Node 18+)
 * Undo:                                                  node setup-offline.mjs --undo
 *
 * What it does:
 *  1. Downloads the Firebase JS SDK (pinned 12.19.0, plus every file it imports), Tailwind 3.4.17 and the
 *     Google Fonts into ./vendor  (everything is staged first: a failed download changes nothing).
 *  2. Writes vendor/manifest.json (the service worker precaches exactly these files).
 *  3. Inserts an import map into index.html so the existing
 *       import ... from "https://www.gstatic.com/firebasejs/12.19.0/..."
 *     lines (app.js, firebase-config.js, and the SDK files themselves) are served from ./vendor/firebase/
 *     with no source change. Nothing else in the project is rewritten.
 */
import { mkdir, writeFile, readFile, rm, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.join(ROOT, "vendor");
const STAGE = path.join(ROOT, "vendor.tmp");
const INDEX = path.join(ROOT, "index.html");

const FB_VERSION = "12.19.0";
const FB_BASE = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
const FB_ENTRY = ["firebase-app", "firebase-app-check", "firebase-auth", "firebase-firestore", "firebase-remote-config", "firebase-ai"].map((n) => `${n}.js`);
const TAILWIND_URL = "https://cdn.tailwindcss.com/3.4.17";
const FONTS_CSS_URL = "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const MARK_RE = /<!-- VENDOR-IMPORTMAP:START -->[\s\S]*?<!-- VENDOR-IMPORTMAP:END -->/;
const MIRROR = process.env.HS_TEST_MIRROR || ""; // only used by the automated test of this script

const mapUrl = (url) => { if (!MIRROR) return url; const u = new URL(url); return `${MIRROR}/${u.host}${u.pathname}`; };
async function get(url, asText = true) {
  let res;
  try { res = await fetch(mapUrl(url), { headers: { "User-Agent": UA } }); }
  catch (e) { throw new Error(`${url} -> ${e.cause?.code || e.message} (is the internet connected?)`); }
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return asText ? res.text() : Buffer.from(await res.arrayBuffer());
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const log = (m) => console.log(m);

async function setIndexBlock(inner) {
  const html = await readFile(INDEX, "utf8");
  if (!MARK_RE.test(html)) throw new Error("index.html has no <!-- VENDOR-IMPORTMAP:START --> / END markers. Use the index.html delivered with this script.");
  await writeFile(INDEX, html.replace(MARK_RE, `<!-- VENDOR-IMPORTMAP:START -->${inner}<!-- VENDOR-IMPORTMAP:END -->`));
}

async function undo() {
  await setIndexBlock("");
  await rm(VENDOR, { recursive: true, force: true });
  log("Undone: import map removed from index.html and ./vendor deleted (the app uses the CDNs again).");
}

async function main() {
  if (process.argv.includes("--undo")) return undo();
  if (typeof fetch !== "function") throw new Error("Node 18 or newer is required (node --version).");
  if (!MARK_RE.test(await readFile(INDEX, "utf8"))) throw new Error("index.html has no VENDOR-IMPORTMAP markers. Use the index.html delivered with this script.");

  await rm(STAGE, { recursive: true, force: true });
  await mkdir(path.join(STAGE, "firebase"), { recursive: true });
  await mkdir(path.join(STAGE, "fonts"), { recursive: true });
  const files = [];

  // 1. Firebase SDK: entry files + everything they import (crawled), unchanged on disk.
  log(`Firebase SDK ${FB_VERSION} ...`);
  const absDep = new RegExp(`${esc(FB_BASE)}([\\w.\\-]+\\.js)`, "g");
  const relDep = /['"]\.\/([\w.\-]+\.js)['"]/g;
  const queue = [...FB_ENTRY], seen = new Set();
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const text = await get(FB_BASE + name);
    if (text.length < 200) throw new Error(`${name} looks empty (${text.length} bytes).`);
    const bare = text.match(/\bfrom\s*['"](@firebase\/[^'"]+)['"]/);
    if (bare) throw new Error(`${name} imports "${bare[1]}" (bare specifier): this SDK build cannot be self-hosted by this script.`);
    for (const m of text.matchAll(absDep)) if (!seen.has(m[1])) queue.push(m[1]);
    for (const m of text.matchAll(relDep)) if (!seen.has(m[1])) queue.push(m[1]);
    await writeFile(path.join(STAGE, "firebase", name), text);
    files.push(`./vendor/firebase/${name}`);
    log(`  ok ${name} (${Math.round(text.length / 1024)} KB)`);
  }

  // 2. Tailwind play script (single self-contained file).
  log("Tailwind 3.4.17 ...");
  const tw = await get(TAILWIND_URL);
  if (tw.length < 50000 || !/tailwind/i.test(tw)) throw new Error(`Tailwind download looks wrong (${tw.length} bytes).`);
  await writeFile(path.join(STAGE, "tailwind-3.4.17.js"), tw);
  files.push("./vendor/tailwind-3.4.17.js");
  log(`  ok tailwind-3.4.17.js (${Math.round(tw.length / 1024)} KB)`);

  // 3. Google Fonts: CSS (requested with a modern UA so it lists woff2) + every font file.
  log("Fonts ...");
  let css = await get(FONTS_CSS_URL);
  const urls = [...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]))];
  if (!urls.length) console.warn("  warning: no font files found in the Fonts CSS; the app will use system fonts offline.");
  for (let i = 0; i < urls.length; i++) {
    const buf = await get(urls[i], false);
    const name = `font-${i}.woff2`;
    await writeFile(path.join(STAGE, "fonts", name), buf);
    css = css.split(urls[i]).join(`./${name}`);
    files.push(`./vendor/fonts/${name}`);
  }
  await writeFile(path.join(STAGE, "fonts", "fonts.css"), css);
  files.push("./vendor/fonts/fonts.css");
  log(`  ok ${urls.length} font files`);

  // 4. Manifest (the service worker precaches exactly this list).
  await writeFile(path.join(STAGE, "manifest.json"), JSON.stringify({ firebase: FB_VERSION, generated: new Date().toISOString(), files }, null, 2));

  // 5. Everything downloaded fine: swap the folder in and enable the import map.
  await rm(VENDOR, { recursive: true, force: true });
  await rename(STAGE, VENDOR);
  await setIndexBlock(`\n    <script type="importmap">{"imports":{"${FB_BASE}":"./vendor/firebase/"}}</script>\n    `);

  log(`\nDone: ${files.length} files in ./vendor. index.html now loads the Firebase SDK from ./vendor/firebase/.`);
  log("Next: reload the app, open DevTools > Network and confirm there are no requests to gstatic.com / cdn.tailwindcss.com.");
  log("Then disconnect the internet and open the local server in a brand-new window: it works without any earlier visit.");
}

main().catch(async (err) => {
  await rm(STAGE, { recursive: true, force: true }).catch(() => {});
  console.error(`\nFAILED: ${err.message}\nNothing was changed (your current files still work with internet).`);
  process.exit(1);
});
