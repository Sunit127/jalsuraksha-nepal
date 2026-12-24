import { describe, expect, it } from "vitest";
import { homeForRole, safeRedirectPath } from "@/lib/auth/roles";
import {
  appReturnUrl,
  isMobileAppUserAgent,
  mobileAppRedirect,
  parseAppReturnUrl,
  validAuthCode,
} from "@/lib/native/mobile-app";

const CODE = "0b1c2d3e-aaaa-4bbb-8ccc-123456789abc";

describe("mobile app portals", () => {
  it("recognises the Android and iOS apps", () => {
    expect(isMobileAppUserAgent("Mozilla/5.0 (Linux; Android 16) JalSurakshaApp/1 fcm/1")).toBe(true);
    expect(isMobileAppUserAgent("Mozilla/5.0 (iPhone) Safari/604.1")).toBe(false);
    expect(isMobileAppUserAgent(null)).toBe(false);
  });

  it("keeps the operations dashboard out of the apps", () => {
    expect(mobileAppRedirect("/dashboard")).toBe("/rescue");
    expect(mobileAppRedirect("/dashboard/users")).toBe("/rescue");
    for (const path of ["/rescue", "/citizen", "/citizen/sos", "/auth/login", "/dashboards"]) {
      expect(mobileAppRedirect(path)).toBeNull();
    }
  });

  it("opens the right portal for each role", () => {
    expect(homeForRole("citizen", { mobileApp: true })).toBe("/citizen");
    expect(homeForRole("rescue", { mobileApp: true })).toBe("/rescue");
    expect(homeForRole("operator", { mobileApp: true })).toBe("/rescue");
    expect(homeForRole("operator")).toBe("/dashboard");
  });
});

describe("Google sign-in return link", () => {
  it("round-trips a code", () => {
    expect(parseAppReturnUrl(appReturnUrl(CODE, "a"))).toEqual({ code: CODE });
  });

  it("reports a failed sign-in, uniquely per attempt", () => {
    expect(parseAppReturnUrl(appReturnUrl(null, "a"))).toEqual({ code: null });
    expect(appReturnUrl(null, "a")).not.toBe(appReturnUrl(null, "b"));
  });

  it("ignores other links and malformed codes", () => {
    for (const url of [undefined, "", "https://evil.example/auth?code=abcdefgh", "np.jalsuraksha.app://other?code=abcdefgh"]) {
      expect(parseAppReturnUrl(url)).toBeNull();
    }
    expect(validAuthCode("abc&next=//evil")).toBeNull();
    expect(validAuthCode(["a", "b"])).toBeNull();
  });
});

describe("safeRedirectPath", () => {
  it("rejects paths a browser would treat as another site", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "", null]) {
      expect(safeRedirectPath(bad, "/citizen")).toBe("/citizen");
    }
    expect(safeRedirectPath("/citizen/profile?x=1", "/citizen")).toBe("/citizen/profile?x=1");
  });
});
