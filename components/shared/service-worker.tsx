"use client";

import { useEffect } from "react";
import { listenToFloodWatch } from "@/lib/native/flood-watch";
import { registerNativePush } from "@/lib/native/push";
import { refreshPushSubscription } from "@/lib/utilities/push-alerts";

// Must match the cache names in public/sw.js (VERSION = "js-v4").
const STATIC_CACHE = "js-v4-static";
const DATA_CACHE = "js-v4-data";

/**
 * The first page load happens before the worker controls the page, so its
 * scripts and the public snapshot never pass through the worker's fetch
 * handler. Cache them directly; otherwise a first-visit reload while offline
 * shows un-hydrated HTML (no buttons) and no alerts/shelters data.
 */
async function warmOfflineCache() {
  const assets = performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((u) => {
      const url = new URL(u);
      return url.origin === location.origin && url.pathname.startsWith("/_next/static/");
    });
  await Promise.allSettled([
    caches.open(STATIC_CACHE).then((c) => c.addAll(assets)),
    caches.open(DATA_CACHE).then((c) => c.add("/api/public/snapshot")),
  ]);
}

/**
 * Registers the offline service worker in production builds, warms the
 * offline caches and keeps this device's lock-screen alert subscription
 * alive on every page (citizen, sign-in, rescue console, …). Skipped in development so hot reload stays reliable.
 */
export function ServiceWorkerRegistration() {
  // Android app: native push (siren with the phone locked). No-op in browsers.
  useEffect(() => {
    void registerNativePush();
    // iPhone app without Apple push.
    listenToFloodWatch();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => navigator.serviceWorker.ready)
        .then(() => Promise.allSettled([warmOfflineCache(), refreshPushSubscription()]))
        .catch((error) => console.warn("[sw] registration failed", error));
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
