"use client";

import { Capacitor } from "@capacitor/core";
import { AUTH_NEXT_COOKIE } from "@/lib/auth/next-cookie";
import { isNativeApp } from "@/lib/native/app";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export type GoogleSignInResult = "started" | "update-app" | "failed";

/**
 * Starts Google sign-in.
 *
 * Website: a normal redirect to Google and back to /auth/callback.
 *
 * Apps: Google refuses to run inside an app's WebView, so it opens in the
 * phone's own browser. It returns to /auth/app-return, which opens the app
 * with a one-time code; NativeAuthReturn then loads /auth/callback in the
 * WebView. The code is useless elsewhere: only this WebView holds the PKCE
 * verifier cookie needed to redeem it.
 */
export async function startGoogleSignIn(next: string | undefined, onClosed: () => void): Promise<GoogleSignInResult> {
  const native = isNativeApp();
  // Apps installed before this feature lack the two plugins.
  if (native && !(Capacitor.isPluginAvailable("Browser") && Capacitor.isPluginAvailable("App"))) return "update-app";

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${AUTH_NEXT_COOKIE}=${encodeURIComponent(next ?? "")}; Path=/auth; Max-Age=${next ? 900 : 0}; SameSite=Lax${secure}`;

  const { data, error } = await getSupabaseBrowserClient().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}${native ? "/auth/app-return" : "/auth/callback"}`,
      queryParams: { prompt: "select_account" },
      skipBrowserRedirect: native,
    },
  });
  if (error || !data.url) {
    console.error("[auth] Google sign-in failed to start", error?.message);
    return "failed";
  }
  if (native) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.removeAllListeners();
    await Browser.addListener("browserFinished", onClosed);
    await Browser.open({ url: data.url });
  }
  return "started";
}
