"use client";

import { isNativeApp, nativePostJson } from "@/lib/native/app";

/**
 * Offline location tracking for an open SOS. GPS works without mobile data,
 * so the phone keeps recording its position; the latest unsent fix is kept
 * here and delivered as soon as any connection comes back:
 *  - by the page (on the `online` event / its retry loop), and
 *  - by the service worker's Background Sync (Android Chrome), which also
 *    works after the tab was closed.
 * Only the latest fix matters: the control centre shows the current position.
 */
export type PendingFix = {
  ref: string;
  token: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  /** When the GPS fix was taken (ISO). */
  recordedAt: string;
};

// Must match public/sw.js (cache name and URL key, background sync tag).
const PENDING_CACHE = "js-v4-pending";
const PENDING_URL = "/__pending/sos-location";
export const LOCATION_SYNC_TAG = "js-sos-location";
const LOCAL_KEY = "js:pending-sos-location";

export async function savePendingFix(fix: PendingFix): Promise<void> {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(fix));
  } catch {
    // Storage unavailable: the in-memory retry still runs while the page is open.
  }
  try {
    if (!("caches" in window) || !("serviceWorker" in navigator)) return;
    const cache = await caches.open(PENDING_CACHE);
    await cache.put(PENDING_URL, new Response(JSON.stringify(fix), { headers: { "Content-Type": "application/json" } }));
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sync = (reg as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined)?.sync;
    await sync?.register(LOCATION_SYNC_TAG);
  } catch {
    // Background Sync unsupported (iPhone, Firefox): the page sends it on reconnect.
  }
}

export function readPendingFix(ref: string): PendingFix | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const fix = raw ? (JSON.parse(raw) as PendingFix) : null;
    return fix && fix.ref === ref ? fix : null;
  } catch {
    return null;
  }
}

/** Clears the pending fix once a fix at least as new has been delivered. */
export async function clearPendingFix(deliveredAt: string): Promise<void> {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const fix = raw ? (JSON.parse(raw) as PendingFix) : null;
    if (fix && Date.parse(fix.recordedAt) <= Date.parse(deliveredAt)) localStorage.removeItem(LOCAL_KEY);
  } catch {
    // Ignore.
  }
  try {
    if ("caches" in window) await (await caches.open(PENDING_CACHE)).delete(PENDING_URL);
  } catch {
    // Ignore.
  }
}

/** POSTs a fix; true when the server stored it (or the SOS no longer exists). */
export async function sendFix(fix: PendingFix): Promise<boolean> {
  // 404 = SOS gone, 400 = fix too old: nothing more to deliver.
  const done = (status: number) => (status >= 200 && status < 300) || status === 404 || status === 400;
  // Android app: native HTTP keeps working with the phone locked.
  if (isNativeApp()) return done(await nativePostJson("/api/sos/location", fix));
  try {
    const res = await fetch("/api/sos/location", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fix),
      keepalive: true,
    });
    // 404 = SOS gone, 400 = fix too old: nothing more to deliver.
    return res.ok || res.status === 404 || res.status === 400;
  } catch {
    return false;
  }
}

type WakeLockSentinelLike = { release(): Promise<void>; released: boolean };

/**
 * Keeps the screen on while live location is shared: browsers stop GPS for
 * web pages once the screen locks. Re-acquired when the page is shown again.
 * Returns a release function.
 */
export function keepScreenOn(onChange: (on: boolean) => void): () => void {
  const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }).wakeLock;
  if (!wl) {
    onChange(false);
    return () => {};
  }
  let sentinel: WakeLockSentinelLike | null = null;
  let stopped = false;
  const acquire = () => {
    if (stopped || document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
    wl.request("screen").then(
      (s) => {
        if (stopped) void s.release();
        else {
          sentinel = s;
          onChange(true);
        }
      },
      () => onChange(false),
    );
  };
  acquire();
  document.addEventListener("visibilitychange", acquire);
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", acquire);
    if (sentinel && !sentinel.released) void sentinel.release();
    onChange(false);
  };
}
