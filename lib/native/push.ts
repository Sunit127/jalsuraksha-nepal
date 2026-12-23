"use client";

import { nativePushAvailable } from "@/lib/native/app";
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

/**
 * Android app: register for Firebase push so flood alerts ring the siren
 * channel ("flood-alarm", created in MainActivity) with the phone locked or
 * the app closed. Asks for the notification permission once (Android 13+);
 * after that it runs silently on every launch and keeps the token current.
 */
export function registerNativePush(): Promise<void> {
  if (!nativePushAvailable()) return Promise.resolve();
  started ??= (async () => {
    try {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      let perm = await PushNotifications.checkPermissions();
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
      if (perm.receive !== "granted") return;

      await PushNotifications.addListener("registration", ({ value }) => {
        try {
          localStorage.setItem(TOKEN_KEY, value);
        } catch {
          // Storage unavailable: the test button stays hidden.
        }
        void fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fcmToken: value }),
        }).catch(() => undefined);
      });
      await PushNotifications.addListener("registrationError", (err) => console.warn("[push] native registration failed", err.error));
      // App open: the in-app siren takes over (fetches the alert and rings).
      await PushNotifications.addListener("pushNotificationReceived", (n) => {
        const data = (n.data ?? {}) as { alertId?: string };
        emitPushedAlert(data.alertId ?? null);
      });
      // Tapped on the lock screen / shade: open that alert.
      await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const url = (notification.data as { url?: string } | undefined)?.url;
        if (url && url.startsWith("/")) window.location.assign(url);
      });
      await PushNotifications.register();
    } catch (error) {
      console.warn("[push] native push unavailable", error);
    }
  })();
  return started;
}
