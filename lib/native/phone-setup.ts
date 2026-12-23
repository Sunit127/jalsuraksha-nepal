"use client";

import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "@/lib/native/app";

/** Native side: android/app/src/main/java/np/jalsuraksha/app/PhoneSetupPlugin.java */
type PhoneSetupPlugin = {
  status(): Promise<PhoneSetupStatus>;
  openNotificationSettings(options: { channel: boolean }): Promise<void>;
  requestIgnoreBattery(): Promise<void>;
  openAppSettings(): Promise<void>;
};

export type PhoneSetupStatus = {
  notifications: boolean;
  alarmChannel: boolean;
  /** "Override Do Not Disturb" is on for the Flood alarms channel (older builds: undefined). */
  dndBypass?: boolean;
  battery: boolean;
  manufacturer: string;
  sdk: number;
};

const PhoneSetup = registerPlugin<PhoneSetupPlugin>("PhoneSetup");

/** null in a browser, or in an older app build without the plugin. */
export async function phoneSetupStatus(): Promise<PhoneSetupStatus | null> {
  if (!isNativeApp()) return null;
  try {
    return await PhoneSetup.status();
  } catch {
    return null;
  }
}

export const openNotificationSettings = (channel: boolean) => PhoneSetup.openNotificationSettings({ channel }).catch(() => undefined);
export const requestIgnoreBattery = () => PhoneSetup.requestIgnoreBattery().catch(() => undefined);

/** Phone makers whose own battery managers stop background apps beyond Android's setting. */
export const MAKERS = ["xiaomi", "oppo", "vivo", "huawei", "samsung"] as const;
export type Maker = (typeof MAKERS)[number] | "other";

export function makerGroup(manufacturer: string): Maker {
  const m = manufacturer.toLowerCase();
  if (/xiaomi|redmi|poco/.test(m)) return "xiaomi";
  if (/oppo|realme|oneplus/.test(m)) return "oppo";
  if (/vivo|iqoo/.test(m)) return "vivo";
  if (/huawei|honor/.test(m)) return "huawei";
  if (/samsung/.test(m)) return "samsung";
  return "other";
}
