import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ platform: "ios", receive: "granted" }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => native.platform !== "web", getPlatform: () => native.platform },
  CapacitorHttp: {},
  registerPlugin: () => ({ checkPermissions: async () => ({ receive: native.receive }) }),
}));

import { iosNotificationsAllowed } from "@/lib/native/phone-setup";

const userAgent = (value: string) => vi.stubGlobal("navigator", { userAgent: value });

describe("iosNotificationsAllowed", () => {
  beforeEach(() => {
    native.platform = "ios";
    native.receive = "granted";
    userAgent("Mozilla/5.0 JalSurakshaApp/1 fcm/1");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reports the permission when the app was built with Firebase", async () => {
    expect(await iosNotificationsAllowed()).toBe(true);
    native.receive = "denied";
    expect(await iosNotificationsAllowed()).toBe(false);
  });

  it("is null without Firebase, where the permission is never requested", async () => {
    userAgent("Mozilla/5.0 JalSurakshaApp/1");
    native.receive = "prompt";
    expect(await iosNotificationsAllowed()).toBeNull();
  });

  it("is null on Android and in a browser", async () => {
    native.platform = "android";
    expect(await iosNotificationsAllowed()).toBeNull();
    native.platform = "web";
    expect(await iosNotificationsAllowed()).toBeNull();
  });
});
