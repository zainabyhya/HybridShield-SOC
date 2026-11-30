/* HybridShield service worker: offline app shell + cached CDN assets.
 * Only GET requests to this origin and a short allow-list of CDNs are handled.
 * Firebase APIs (Firestore, Auth, Remote Config, AI Logic, App Check) are never intercepted. */
const VERSION = "hs-v13";
const FB = "https://www.gstatic.com/firebasejs/12.19.0/";

const SHELL = ["./", "./index.html", "./app.js", "./firebase-config.js", "./styles.css"];
const SDK = ["firebase-app", "firebase-app-check", "firebase-auth", "firebase-firestore", "firebase-remote-config", "firebase-ai"].map((n) => `${FB}${n}.js`);
const CDN_NO_CORS = [
  "https://cdn.tailwindcss.com/3.4.17",
  "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap"
];

// Copy an entry from ANY existing cache (e.g. the previous version) into the new one.
async function reuseOld(cache, url) {
  const old = await caches.match(url);
  if (!old) return false;
  await cache.put(url, old);
  return true;
}

// reuse = pinned/versioned CDN files that never change: keep the cached copy, only hit the network if we have none.
// Own files (reuse = false) are fetched fresh; if the network fails (offline install), the previous copy is kept
// instead of leaving the new cache empty (a new worker can install while offline when served from localhost).
async function precache(cache, url, mode, reuse = false) {
  if (reuse && (await reuseOld(cache, url))) return;
  try {
    const res = await fetch(new Request(url, { mode, credentials: "omit" }));
    if (res.ok || res.type === "opaque") await cache.put(url, res);
    else throw new Error(`${url} -> ${res.status}`);
  } catch (err) {
    if (await reuseOld(cache, url)) return;
    throw err;
  }
}

// vendor/manifest.json exists only after `node setup-offline.mjs` was run: it lists the self-hosted files.
async function loadVendorManifest() {
  try {
    const r = await fetch("./vendor/manifest.json", { cache: "no-store" });
    if (r.ok) { const m = await r.json(); if (Array.isArray(m.files)) return m; }
  } catch { /* no vendor folder (or offline): CDN mode */ }
  return null;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const vendor = await loadVendorManifest();
    await Promise.allSettled([
      ...SHELL.map((u) => precache(cache, u, "same-origin")),
      ...(vendor
        ? ["./vendor/manifest.json", ...vendor.files].map((u) => precache(cache, u, "same-origin"))
        : [...SDK.map((u) => precache(cache, u, "cors", true)), ...CDN_NO_CORS.map((u) => precache(cache, u, "no-cors", true))])
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));

// Own files: fresh when online (so a new deploy shows immediately), cached copy when offline.
async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([fetch(req), timeout(10000)]);
    if (res.status === 200) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === "navigate" ? await cache.match("./index.html") : null)
      || Response.error();
  }
}

// Versioned SDK files and font binaries never change: cache first.
async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200 || res.type === "opaque") cache.put(req, res.clone()).catch(() => {});
  return res;
}

// Unversioned CDN assets (Google Fonts CSS): serve the cached copy instantly, refresh in the background.
async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const refresh = fetch(req).then((res) => { if (res.status === 200 || res.type === "opaque") cache.put(req, res.clone()).catch(() => {}); return res; }).catch(() => null);
  return hit || (await refresh) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith("/sw.js")) return;
    event.respondWith(networkFirst(req));
  } else if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
    event.respondWith(cacheFirst(req));
  } else if (url.hostname === "fonts.gstatic.com" || url.hostname === "cdn.tailwindcss.com") {
    // Tailwind is pinned to an exact version (3.4.17), so like the Firebase SDK it never changes: cache first.
    event.respondWith(cacheFirst(req));
  } else if (url.hostname === "fonts.googleapis.com") {
    event.respondWith(staleWhileRevalidate(req));
  }
});

// The page asks "am I really offline-ready?" and gets an honest answer.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "status") return;
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    let vendor = null;
    try { const m = await cache.match("./vendor/manifest.json"); if (m) vendor = await m.json(); } catch { /* CDN mode */ }
    const need = [...SHELL, ...(vendor ? ["./vendor/manifest.json", ...vendor.files] : [...SDK, ...CDN_NO_CORS])];
    let missing = 0;
    for (const u of need) if (!(await cache.match(u))) missing++;
    const all = await self.clients.matchAll();
    all.forEach((c) => c.postMessage({ type: "offline-status", ready: missing === 0, missing }));
  })());
});
