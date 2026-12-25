"use client";

/**
 * Lock-screen flood alerts via Web Push. The service worker (public/sw.js)
 * shows the notification; the server sends one per new alert.
 *
 * iPhone/iPad only allow web push for apps added to the Home Screen
 * (iOS 16.4+), so there the state is "needs-install" until then.
 */
export type PushState = "unsupported" | "needs-install" | "off" | "on" | "denied";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
/** Set when the person turns alerts off here, so they are not silently restored. */
const OPT_OUT_KEY = "js:push-opt-out";
/** Message the service worker sends open pages when a flood alert push arrives. */
export const PUSHED_ALERT_MESSAGE = "js:flood-alert";

function setOptOut(on: boolean) {
  try {
    if (on) localStorage.setItem(OPT_OUT_KEY, "1");
    else localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    // Storage unavailable.
  }
}

function optedOut(): boolean {
  try {
    return localStorage.getItem(OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The service worker is only registered in production builds. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (process.env.NODE_ENV !== "production") return null;
  try {
    return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  } catch {
    return null;
  }
}

async function save(sub: PushSubscription): Promise<boolean> {
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  }).catch(() => null);
  return Boolean(res?.ok);
}

export async function readPushState(): Promise<PushState> {
  if (typeof window === "undefined" || !VAPID_PUBLIC_KEY || !window.isSecureContext) return "unsupported";
  if (isIos() && !isStandalone()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  if (!reg) return "unsupported";
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/**
 * Asks for permission (call from a tap), subscribes and saves the
 * subscription on the server.
 */
export async function enablePushAlerts(): Promise<PushState> {
  const state = await readPushState();
  if (state === "unsupported" || state === "needs-install" || state === "denied") return state;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await registration();
  if (!reg) return "unsupported";
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  if (!(await save(sub))) return "off";
  setOptOut(false);
  return "on";
}

export async function disablePushAlerts(): Promise<PushState> {
  setOptOut(true);
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => null);
    await sub.unsubscribe().catch(() => false);
  }
  return "off";
}

/** Saves this browser's subscription again, so it belongs to the current session (which may start with an SOS). */
export async function linkPushSubscription(): Promise<boolean> {
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub ? save(sub) : false;
}

/** Before signing out: flood alerts keep coming, news for the account does not. */
export async function unlinkPushSubscription(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await fetch("/api/push/subscribe", {
    method: "POST",
    // No cookies: saved as a device without a person.
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
    signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
}

let refreshing: Promise<void> | null = null;

/**
 * On each page load: re-send the subscription (links a new sign-in, and
 * restores it if the server dropped it). If permission is still granted but
 * the browser lost the subscription (expired or rotated), subscribe again
 * without a prompt — unless the person turned alerts off. Shared per load.
 */
export function refreshPushSubscription(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const state = await readPushState();
      if (state === "on") {
        const sub = await (await registration())?.pushManager.getSubscription();
        if (sub) await save(sub);
      } else if (state === "off" && Notification.permission === "granted" && !optedOut()) {
        await enablePushAlerts();
      }
    } catch {
      // Best-effort; the toggle still lets the person turn alerts on.
    }
  })();
  return refreshing;
}

/** Announces a flood alert push to this page (used by the Android app's native push). */
export function emitPushedAlert(alertId: string | null) {
  window.dispatchEvent(new CustomEvent(PUSHED_ALERT_MESSAGE, { detail: alertId }));
}

/**
 * Calls `listener` when a flood alert push reaches this page: relayed by the
 * service worker (web) or by the Android app's native push.
 */
export function onPushedAlert(listener: (alertId: string | null) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const fromApp = (event: Event) => listener((event as CustomEvent<string | null>).detail ?? null);
  window.addEventListener(PUSHED_ALERT_MESSAGE, fromApp);
  const sw = "serviceWorker" in navigator ? navigator.serviceWorker : null;
  const fromWorker = (event: MessageEvent) => {
    const data = event.data as { type?: string; alertId?: string } | null;
    if (data?.type === PUSHED_ALERT_MESSAGE) listener(data.alertId ?? null);
  };
  sw?.addEventListener("message", fromWorker);
  return () => {
    window.removeEventListener(PUSHED_ALERT_MESSAGE, fromApp);
    sw?.removeEventListener("message", fromWorker);
  };
}
