"use client";

import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";

/**
 * Bridge to the Android and iOS apps (Capacitor, see capacitor.config.ts). The app
 * loads this same website, so every page works in both. In a normal browser
 * `isNativeApp()` is false and nothing here runs.
 */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** The app was built with Firebase (google-services.json), so native push works. */
export function nativePushAvailable(): boolean {
  return isNativeApp() && /\bfcm\/1\b/.test(navigator.userAgent);
}

// ---------------------------------------------------------------------------
// Background location (foreground service: keeps running with the phone locked)
// ---------------------------------------------------------------------------

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

export type NativeFix = { latitude: number; longitude: number; accuracy: number; timestamp: number };

/**
 * Starts tracking with the app's foreground service. Android shows a
 * persistent "Sharing your location" notification, and updates keep coming
 * when the screen is locked or the app is in the background.
 */
export async function startNativeTracking(
  onFix: (fix: NativeFix) => void,
  onError: (code: "denied" | "unavailable") => void,
  notice = {
    title: "Sharing your location with rescuers",
    message: "JalSuraksha keeps sending your position while your SOS is open.",
  },
): Promise<() => void> {
  const id = await BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: notice.title,
      backgroundMessage: notice.message,
      requestPermissions: true,
      stale: false,
      distanceFilter: 10,
    },
    (location, error) => {
      if (error) {
        onError(error.code === "NOT_AUTHORIZED" ? "denied" : "unavailable");
        return;
      }
      if (location) {
        onFix({
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
          timestamp: location.time ?? Date.now(),
        });
      }
    },
  );
  return () => {
    void BackgroundGeolocation.removeWatcher({ id }).catch(() => undefined);
  };
}

/** Opens the app's settings (e.g. after location permission was denied). */
export function openNativeSettings() {
  void BackgroundGeolocation.openSettings().catch(() => undefined);
}

/**
 * POST from native code: WebView requests are throttled after a few minutes
 * in the background, native ones are not. Returns the HTTP status (0 = no network).
 */
export async function nativePostJson(path: string, body: unknown, headers: Record<string, string> = {}): Promise<number> {
  try {
    const res = await CapacitorHttp.post({
      url: new URL(path, window.location.origin).href,
      headers: { "Content-Type": "application/json", ...headers },
      data: body,
    });
    return res.status;
  } catch {
    return 0;
  }
}
