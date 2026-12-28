const CACHE = "fekka-pwa-v7-2";
const ASSETS = [
  "./",
  "./index.html",
  "./preview.png",
  "./manifest.webmanifest",
  "./style.css",
  "./cairo.woff2",
  "./fekka.ico",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icons.js",
  "./engine.js",
  "./app.js","./drive.js","./device.js","./ledger.js",
  "./pages.js",
  "./records.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))) // من الموقع نفسه، مش من ذاكرة المتصفح القديمة
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fekka-pwa-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (!e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, {ignoreSearch:true});
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch { return e.request.mode === "navigate" ? cache.match("./index.html") : Response.error(); }
  })());
});
