"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { isNativeApp } from "@/lib/native/app";
import { parseAppReturnUrl } from "@/lib/native/mobile-app";

const HANDLED_KEY = "js:auth-return";

/** Apps only: finishes Google sign-in when the phone's browser opens the app again. */
export function NativeAuthReturn() {
  useEffect(() => {
    if (!isNativeApp() || !Capacitor.isPluginAvailable("App")) return;
    let removed = false;
    let remove: (() => void) | undefined;

    function finish(url: string | undefined) {
      const result = parseAppReturnUrl(url);
      if (!result || !url) return;
      // The launch link stays readable after every page load: use it once.
      try {
        if (localStorage.getItem(HANDLED_KEY) === url) return;
        localStorage.setItem(HANDLED_KEY, url);
      } catch {
        return;
      }
      if (Capacitor.isPluginAvailable("Browser")) {
        void import("@capacitor/browser").then(({ Browser }) => Browser.close()).catch(() => undefined);
      }
      window.location.replace(
        result.code ? `/auth/callback?code=${encodeURIComponent(result.code)}` : "/auth/login?error=google",
      );
    }

    void (async () => {
      const { App } = await import("@capacitor/app");
      const handle = await App.addListener("appUrlOpen", ({ url }) => finish(url));
      if (removed) return void handle.remove();
      remove = () => void handle.remove();
      // The phone may have closed the app while the browser was open.
      finish((await App.getLaunchUrl())?.url);
    })().catch((error) => console.warn("[auth] app return unavailable", error));

    return () => {
      removed = true;
      remove?.();
    };
  }, []);
  return null;
}
