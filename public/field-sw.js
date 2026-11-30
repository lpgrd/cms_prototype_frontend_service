/**
 * Service worker for /field (the field app in the browser): keeps it opening and working with no signal.
 * Registered from src/app/field/_components/field-app.tsx with scope /field, so it only sees requests made by the
 * field screens; the rest of the portal is untouched.
 *
 * - The /field page: network first (fresh when online), the last good copy when offline.
 * - /_next/static/*: hashed file names never change, so cache first. The page's own files are cached up front.
 * - OpenStreetMap tiles and board photos: kept as they are viewed (tiles capped), so areas seen once work offline.
 * - /api: never cached; the app's own sync handles being offline.
 *
 * Bump VERSION to drop the cached page on the next visit (static files and tiles are kept: their names are unique).
 */
const VERSION = "v1";
const SHELL = `gj-field-shell-${VERSION}`;
const STATIC = "gj-field-static";
const TILES = "gj-field-tiles";
const PHOTOS = "gj-field-photos";
const MAX_TILES = 3000;
const PAGE = "/field";
const SHELL_FILES = ["/field.webmanifest", "/field-icon-192.png", "/field-icon-512.png"];

/** Caches the page's scripts, styles and fonts so the first offline visit works, not only the second. */
async function cachePageAssets(html) {
  const urls = [...new Set([...html.matchAll(/["'(](\/_next\/static\/[^"'()\s]+)/g)].map((m) => m[1]))];
  const cache = await caches.open(STATIC);
  await Promise.all(
    urls.map(async (url) => {
      if (await cache.match(url)) return;
      try {
        const res = await fetch(url);
        if (res.ok) await cache.put(url, res);
      } catch {
        // Picked up on the next visit.
      }
    }),
  );
}

async function storePage(response) {
  const cache = await caches.open(SHELL);
  await cache.put(PAGE, response.clone());
  await cachePageAssets(await response.text());
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await Promise.all(SHELL_FILES.map((f) => shell.add(f).catch(() => undefined)));
      try {
        // Only a signed-in visit returns the page itself (otherwise the server redirects to sign-in).
        const res = await fetch(PAGE, { credentials: "include" });
        if (res.ok && !res.redirected) await storePage(res);
      } catch {
        // Offline while installing: the page is cached on the next visit.
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("gj-field-shell-") && n !== SHELL).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

async function trimTiles() {
  const cache = await caches.open(TILES);
  const keys = await cache.keys();
  // Oldest first (insertion order); drop a batch so this runs rarely.
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES + 200).map((k) => cache.delete(k)));
}

async function cacheFirst(request, cacheName, onStore) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") {
    await cache.put(request, res.clone());
    if (onStore) onStore();
  }
  return res;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await withTimeout(fetch(request), 8000);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error("offline");
  }
}

async function page(event) {
  try {
    // The request as the browser made it: a redirect to sign-in passes straight through.
    const res = await withTimeout(fetch(event.request), 6000);
    if (res.ok && res.type === "basic") event.waitUntil(storePage(res.clone()).catch(() => undefined));
    return res;
  } catch {
    const cached = await caches.match(PAGE);
    if (cached) return cached;
    return new Response(
      "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>GJ Field</title>" +
        "<body style='font-family:system-ui;padding:24px'><h1>No connection</h1><p>Open GJ Field once with a signal (signed in) so it can work offline after that.</p>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname === "tile.openstreetmap.org") {
    event.respondWith(cacheFirst(request, TILES, () => void trimTiles()));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === PAGE) {
    event.respondWith(page(event));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (/^\/api\/ad-boards\/[^/]+\/photo$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, PHOTOS));
    return;
  }
  if (SHELL_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
  // Everything else (the API above all) goes to the network as usual.
});
