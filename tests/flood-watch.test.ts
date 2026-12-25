import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ platform: "ios", plugin: true, testFails: false }));
const on = { enabled: true, running: true, notifications: true, location: "always" as const, lastCheck: 1 };

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => native.platform !== "web",
    getPlatform: () => native.platform,
    isPluginAvailable: () => native.plugin,
  },
  CapacitorHttp: {},
  registerPlugin: () => ({
    addListener: async (_: string, listener: (e: { alertId: string }) => void) => listener({ alertId: "a1" }),
    status: async () => on,
    test: async () => {
      if (native.testFails) throw new Error("off");
    },
  }),
}));

import { floodWatchReady, floodWatchStatus, listenToFloodWatch, testFloodWatch } from "@/lib/native/flood-watch";
import { PUSHED_ALERT_MESSAGE } from "@/lib/utilities/push-alerts";

const userAgent = (value: string) => vi.stubGlobal("navigator", { userAgent: value });

describe("flood watch", () => {
  beforeEach(() => {
    Object.assign(native, { platform: "ios", plugin: true, testFails: false });
    userAgent("Mozilla/5.0 JalSurakshaApp/1");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is offered on iPhones without Apple push", async () => {
    expect(await floodWatchStatus()).toEqual(on);
  });

  it("is not offered with Apple push, in older apps, on Android or in a browser", async () => {
    userAgent("Mozilla/5.0 JalSurakshaApp/1 fcm/1");
    expect(await floodWatchStatus()).toBeNull();
    userAgent("Mozilla/5.0 JalSurakshaApp/1");
    native.plugin = false;
    expect(await floodWatchStatus()).toBeNull();
    native.plugin = true;
    for (native.platform of ["android", "web"]) expect(await floodWatchStatus()).toBeNull();
  });

  it("is ready only when on, running and allowed to notify", () => {
    expect(floodWatchReady(on)).toBe(true);
    for (const off of ["enabled", "running", "notifications"]) expect(floodWatchReady({ ...on, [off]: false })).toBe(false);
  });

  it("passes alerts found while the app is open to the page", () => {
    const target = new EventTarget();
    const heard: string[] = [];
    target.addEventListener(PUSHED_ALERT_MESSAGE, (e) => heard.push((e as CustomEvent<string>).detail));
    vi.stubGlobal("window", target);
    listenToFloodWatch();
    expect(heard).toEqual(["a1"]);
  });

  it("reports a test that could not start", async () => {
    expect(await testFloodWatch()).toBe("ok");
    native.testFails = true;
    expect(await testFloodWatch()).toBe("unavailable");
  });
});
