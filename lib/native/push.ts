"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { FirebaseMessagingPlugin } from "@capacitor-firebase/messaging";
import { nativePushAvailable } from "@/lib/native/app";
import { announceMission } from "@/lib/utilities/announce-mission";
import { emitPushedAlert } from "@/lib/utilities/push-alerts";

let started: Promise<void> | null = null;
const TOKEN_KEY = "js:fcm-token";

/** This install's FCM token, once registered (used by "Test the alarm"). */
export function nativePushToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Asks the server to ring this phone once, after a short delay. */
export async function requestTestAlarm(): Promise<"ok" | "unavailable" | "failed"> {
  const token = nativePushToken();
  if (!token) return "unavailable";
  try {
    const res = await fetch("/api/push/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fcmToken: token }),
    });
    return res.ok ? "ok" : res.status === 404 ? "unavailable" : "failed";
  } catch {
    return "failed";
  }
}

/** iOS push (native side: @capacitor-firebase/messaging). Type-only import keeps the Firebase web SDK out of the bundle. */
const FirebaseMessaging = registerPlugin<FirebaseMessagingPlugin>("FirebaseMessaging");

/** Remembers this install's FCM token and links it to the server's push list. */
async function saveToken(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Storage unavailable: the test button stays hidden.
  }
  try {
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fcmToken: token }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Links this install to the current session (which may start with an SOS). False without permission. */
export async function linkNativePush(): Promise<boolean> {
  await registerNativePush();
  const token = nativePushToken();
  return token ? saveToken(token) : false;
}

/** Before signing out: flood alerts keep coming, news for the account does not. */
export async function unlinkNativePush(): Promise<void> {
  const token = nativePushToken();
  if (!token) return;
  await fetch("/api/push/subscribe", {
    method: "POST",
    // No cookies: saved as a device without a person.
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fcmToken: token }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
}

/** News about the person's own SOS is shown by the page (SosUpdateToasts), not as a flood alert. */
function announce(data: unknown, title?: string, body?: string) {
  const { alertId, kind } = (data ?? {}) as { alertId?: string; kind?: string };
  if (kind === "mission") announceMission(title ?? "NEW MISSION", body ?? "");
  else if (kind !== "sos") emitPushedAlert(alertId ?? null);
}

function openFromNotification(data: unknown) {
  const url = (data as { url?: string } | undefined)?.url;
  if (url && url.startsWith("/")) window.location.assign(url);
}

/**
 * Android: @capacitor/push-notifications; alarms ring the siren channel
 * ("flood-alarm", created in MainActivity).
 */
async function registerAndroid() {
  const { PushNotifications } = await import("@capacitor/push-notifications");
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") return;

  await PushNotifications.addListener("registration", ({ value }) => void saveToken(value));
  await PushNotifications.addListener("registrationError", (err) => console.warn("[push] native registration failed", err.error));
  // App open: the in-app siren takes over (fetches the alert and rings).
  await PushNotifications.addListener("pushNotificationReceived", (n) => announce(n.data, n.title, n.body));
  // Tapped on the lock screen / shade: open that alert.
  await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => openFromNotification(notification.data));
  await PushNotifications.register();
}

/**
 * iOS: Firebase Messaging turns the APNs token into an FCM token, so the
 * server sends to iPhones and Android phones the same way. Urgent alarms play
 * siren.wav from the app bundle as time-sensitive notifications.
 */
async function registerIos() {
  let perm = await FirebaseMessaging.checkPermissions();
  if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await FirebaseMessaging.requestPermissions();
  if (perm.receive !== "granted") return;

  // The FCM token can arrive after the APNs token, so listen as well as ask.
  await FirebaseMessaging.addListener("tokenReceived", ({ token }) => void saveToken(token));
  await FirebaseMessaging.addListener("notificationReceived", ({ notification }) => announce(notification.data, notification.title, notification.body));
  await FirebaseMessaging.addListener("notificationActionPerformed", ({ notification }) => openFromNotification(notification.data));
  try {
    const { token } = await FirebaseMessaging.getToken();
    await saveToken(token);
  } catch (error) {
    // Usually "APNs token not set yet": tokenReceived delivers it shortly.
    console.warn("[push] FCM token not ready yet", error);
  }
}

/**
 * App (Android or iOS): register for Firebase push so flood alerts ring with
 * the phone locked or the app closed. Asks for the notification permission
 * once; after that it runs silently on every launch and keeps the token current.
 */
export function registerNativePush(): Promise<void> {
  if (!nativePushAvailable()) return Promise.resolve();
  started ??= (async () => {
    try {
      if (Capacitor.getPlatform() === "ios") await registerIos();
      else await registerAndroid();
    } catch (error) {
      console.warn("[push] native push unavailable", error);
    }
  })();
  return started;
}
