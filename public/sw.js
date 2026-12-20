/*
 * JalSuraksha service worker — offline-first basics for an emergency app.
 *
 *  - App shell + key citizen pages: network-first, fall back to cache, then
 *    to /offline.
 *  - Next.js static assets: cache-first (content-hashed).
 *  - /api/public/snapshot (alerts, shelters, contacts, safety tips):
 *    network-first with cached fallback.
 *  - OpenStreetMap tiles: cache-first with a size cap, so recently viewed
 *    map areas still render offline.
 * Supabase API/realtime and all POST requests are never cached.
 */
const VERSION = "js-v4";
const SHELL = `${VERSION}-shell`;
const STATIC = `${VERSION}-static`;
const DATA = `${VERSION}-data`;
const TILES = `${VERSION}-tiles`;
const MAX_TILES = 400;

const PRECACHE = [
  "/offline",
  "/citizen",
  "/citizen/sos",
  "/citizen/shelters",
  "/citizen/map",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
];

/** Scripts/styles a cached page needs, so it can also hydrate offline. */
async function precacheAssetsOf(pages) {
  const shell = await caches.open(SHELL);
  const assets = new Set();
  for (const url of pages) {
    const res = await shell.match(url);
    if (!res) continue;
    const html = await res.text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\s)<>\\]+/g)) assets.add(m[0]);
  }
  const cache = await caches.open(STATIC);
  await Promise.allSettled([...assets].map((a) => cache.add(a)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(new Request(url, { cache: "reload" })))))
      .then(() => precacheAssetsOf(PRECACHE.filter((u) => !u.includes("."))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;
    if (fallbackUrl) return offlineFallback(request, fallbackUrl);
    return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

/**
 * Navigate to the offline page rather than serving its HTML at another URL:
 * the app router hydrates against the address bar, so /offline markup shown
 * at /dashboard crashes into the error screen.
 */
async function offlineFallback(request, fallbackUrl) {
  const fallback = await caches.match(fallbackUrl);
  if (!fallback) return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  if (request.mode === "navigate" && new URL(request.url).pathname !== fallbackUrl) {
    return Response.redirect(fallbackUrl, 302);
  }
  return fallback;
}

async function cacheFirst(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok || response.type === "opaque") {
      cache.put(request, response.clone());
      if (maxEntries) trimCache(cacheName, maxEntries);
    }
    return response;
  } catch {
    return new Response("", { status: 504 });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname.endsWith("tile.openstreetmap.org")) {
    event.respondWith(cacheFirst(request, TILES, MAX_TILES));
    return;
  }
  if (url.origin !== self.location.origin) return; // Supabase etc.: never cached

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (url.pathname === "/api/public/snapshot") {
    event.respondWith(networkFirst(request, DATA));
    return;
  }
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    // Only public citizen pages are cached; staff pages always hit the network.
    const cacheable = url.pathname === "/" || url.pathname.startsWith("/citizen") || url.pathname === "/offline";
    event.respondWith(cacheable ? networkFirst(request, SHELL, "/offline") : fetch(request).catch(() => offlineFallback(request, "/offline")));
  }
});

/*
 * Lock-screen flood alerts (Web Push). The server sends
 * { title, body, tag, url, urgent, alertId } — see lib/services/push.ts.
 *
 *  - The notification stays until dismissed and uses the device's
 *    notification sound and a long vibration.
 *  - Urgent (high/danger) alerts ring again every few seconds, like an
 *    alarm, until the person opens or dismisses it, or the app is on screen.
 *  - Open pages (e.g. a background tab, or the app left open when the phone
 *    was locked) are told straight away so their in-app siren starts even if
 *    their live connection was asleep.
 *  - Opening it shows the in-app siren for that alert.
 */
const PUSHED_ALERT_MESSAGE = "js:flood-alert"; // keep in sync with lib/utilities/push-alerts.ts
const REPEAT_GAP_MS = 8000;
const URGENT_REPEATS = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function windows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

async function appOnScreen() {
  return (await windows()).some((w) => w.visibilityState === "visible");
}

async function stillShowing(tag) {
  try {
    return (await self.registration.getNotifications({ tag })).length > 0;
  } catch {
    return true;
  }
}

async function ring(title, options, repeats) {
  await self.registration.showNotification(title, options);
  for (let i = 0; i < repeats; i++) {
    await sleep(REPEAT_GAP_MS);
    if ((await appOnScreen()) || !(await stillShowing(options.tag))) return;
    await self.registration.showNotification(title, { ...options, renotify: true, timestamp: Date.now() });
  }
}

async function wakePages(alertId) {
  for (const w of await windows()) w.postMessage({ type: PUSHED_ALERT_MESSAGE, alertId: alertId || null });
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "JalSuraksha flood alert";
  const options = {
    body: data.body || "Open JalSuraksha for details.",
    tag: data.tag || "jalsuraksha-alert",
    renotify: true,
    requireInteraction: true,
    silent: false,
    timestamp: Date.now(),
    vibrate: data.urgent
      ? [800, 200, 800, 200, 800, 200, 800, 200, 800]
      : [500, 200, 500, 200, 500],
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/citizen/alerts" },
  };
  event.waitUntil(
    Promise.allSettled([
      wakePages(data.alertId),
      ring(title, options, data.urgent ? URGENT_REPEATS : 0),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/citizen/alerts", self.location.origin).href;
  event.waitUntil(
    windows().then((open) => {
      const win = open.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) return win.focus().then((w) => (w && "navigate" in w ? w.navigate(url) : w));
      return self.clients.openWindow(url);
    }),
  );
});

/*
 * Browsers occasionally expire or rotate a push subscription. Without this,
 * the server keeps the old endpoint, gets 410 Gone, deletes it, and the
 * phone silently stops receiving lock-screen alerts.
 */
self.addEventListener("pushsubscriptionchange", (event) => {
  const post = (method, body) =>
    fetch("/api/push/subscribe", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      let sub = event.newSubscription || (await self.registration.pushManager.getSubscription());
      const key = old && old.options && old.options.applicationServerKey;
      if (!sub && key) sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      if (sub) await post("POST", sub.toJSON());
      if (old && (!sub || old.endpoint !== sub.endpoint)) await post("DELETE", { endpoint: old.endpoint });
    })().catch(() => undefined),
  );
});

/*
 * Offline SOS location (see lib/utilities/offline-location.ts). The page
 * stores the latest GPS fix it could not send; when the phone gets any
 * connection back, Background Sync (Android Chrome) delivers it — even if
 * the tab was closed. A failed attempt throws so the browser retries later.
 */
const PENDING_CACHE = `${VERSION}-pending`;
const PENDING_URL = "/__pending/sos-location";
const LOCATION_SYNC_TAG = "js-sos-location";

async function deliverPendingLocation() {
  const cache = await caches.open(PENDING_CACHE);
  const stored = await cache.match(PENDING_URL);
  if (!stored) return;
  const body = await stored.text();
  const res = await fetch("/api/sos/location", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    credentials: "same-origin",
  });
  // 404 = SOS gone, 400 = fix too old: nothing left to deliver.
  if (!res.ok && res.status !== 404 && res.status !== 400) throw new Error(`location sync failed: ${res.status}`);
  // Only delete it if the page did not store a newer fix meanwhile.
  const now = await cache.match(PENDING_URL);
  if (now && (await now.text()) === body) await cache.delete(PENDING_URL);
}

self.addEventListener("sync", (event) => {
  if (event.tag === LOCATION_SYNC_TAG) event.waitUntil(deliverPendingLocation());
});
