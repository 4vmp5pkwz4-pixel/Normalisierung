/*
 * sw.js — Offline app-shell service worker.
 * Local assets use stale-while-revalidate (instant load, refreshed in the
 * background). Cross-origin requests (the Three.js / Tesseract.js CDN) are not
 * intercepted, so they always go to the network. The core engine works offline.
 */
const CACHE = "norma-v3";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icon.svg",
  "./css/styles.css",
  "./js/app.js",
  "./js/i18n.js",
  "./js/parser.js",
  "./js/nlu.js",
  "./js/steps.js",
  "./js/ai.js",
  "./js/engine/core.js",
  "./js/engine/normalforms.js",
  "./js/engine/decompose.js",
  "./js/viz/diagrams.js",
  "./js/viz/graph3d.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first for our own files: always serve the latest when online, fall
// back to cache only when offline. Avoids stale app versions after a deploy.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let CDN libs hit the network

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("./index.html")))
  );
});
