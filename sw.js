// Offline cache.
//  - App files: cache-first (page itself network-first so updates arrive).
//  - Map tiles and elevation tiles: kept as you view them, so areas you have opened work offline.
//    No bulk pre-downloading: the free tile servers do not allow it.
const CACHE = "spl-v6";
const TILES = "spl-tiles-v1";
const MAX_TILES = 3000;
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
  "./icon-maskable-512.png", "./apple-touch-icon.png", "./lib/leaflet.js", "./lib/leaflet.css", "./lib/proj4.js", "./lib/fflate.js"];
const TILE_HOSTS = ["tile.opentopomap.org", "tile.openstreetmap.org", "server.arcgisonline.com", "s3.amazonaws.com"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

let added = 0;
async function trimTiles() {
  const c = await caches.open(TILES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);   // oldest first
}

self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put("./index.html", cp)); return r; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  const isTile = TILE_HOSTS.indexOf(url.hostname) >= 0 && (url.hostname !== "s3.amazonaws.com" || url.pathname.indexOf("/elevation-tiles-prod/") === 0);
  if (isTile) {
    e.respondWith(caches.open(TILES).then(c => c.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === "opaque") { c.put(req, r.clone()); if (++added % 100 === 0) trimTiles(); }
      return r;
    }))));
    return;
  }
  if (url.origin === location.origin || url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return r;
    })));
  }
});
