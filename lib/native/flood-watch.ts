"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { isNativeApp, nativePushAvailable } from "@/lib/native/app";

export type FloodWatchStatus = {
  /** The person turned it on. */
  enabled: boolean;
  /** It is checking for alerts now. */
  running: boolean;
  notifications: boolean;
  location: "always" | "whenInUse" | "denied" | "prompt";
  /** Last successful check (ms since 1970), 0 if none since the app started. */
  lastCheck: number;
};

/** Native side: ios/App/App/FloodWatch.swift */
type FloodWatchPlugin = {
  status(): Promise<FloodWatchStatus>;
  enable(): Promise<FloodWatchStatus>;
  disable(): Promise<FloodWatchStatus>;
  test(): Promise<void>;
};

const FloodWatch = registerPlugin<FloodWatchPlugin>("FloodWatch");

/**
 * iPhone builds without Apple push (free Apple account): the app itself keeps
 * checking for flood alerts in the background. Builds with push don't need it.
 */
export function floodWatchAvailable(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === "ios" && !nativePushAvailable() && Capacitor.isPluginAvailable("FloodWatch");
}

export async function floodWatchStatus(): Promise<FloodWatchStatus | null> {
  if (!floodWatchAvailable()) return null;
  try {
    return await FloodWatch.status();
  } catch {
    return null;
  }
}

export const enableFloodWatch = () => FloodWatch.enable().catch(() => null);
export const disableFloodWatch = () => FloodWatch.disable().catch(() => null);

/** Everything the closed-app siren depends on is in place. */
export function floodWatchReady(status: FloodWatchStatus): boolean {
  return status.enabled && status.running && status.notifications;
}

/** Rings this phone in 15 seconds, the same way a real alert does. */
export async function testFloodWatch(): Promise<"ok" | "unavailable"> {
  try {
    await FloodWatch.test();
    return "ok";
  } catch {
    return "unavailable";
  }
}
