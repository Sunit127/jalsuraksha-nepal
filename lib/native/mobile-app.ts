/**
 * Rules for the Android and iOS apps that both the server and the browser
 * need (no Capacitor imports here).
 *
 * The apps offer two portals: the citizen app and the rescue team portal. The
 * operations dashboard is website-only. The user agent only decides what is
 * shown; access itself is always enforced by role checks and RLS.
 */
export const APP_URL_SCHEME = "np.jalsuraksha.app";

/** The apps add "JalSurakshaApp/1" to the user agent (capacitor.config.ts). */
export function isMobileAppUserAgent(userAgent: string | null | undefined): boolean {
  return /\bJalSurakshaApp\//.test(userAgent ?? "");
}

/** Where the apps go instead of a website-only page (null = page is available). */
export function mobileAppRedirect(pathname: string): string | null {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/") ? "/rescue" : null;
}

/** Auth codes from Supabase are short URL-safe strings; anything else is ignored. */
const AUTH_CODE = /^[A-Za-z0-9._~-]{8,512}$/;

export function validAuthCode(code: unknown): string | null {
  return typeof code === "string" && AUTH_CODE.test(code) ? code : null;
}

/**
 * Link that hands the sign-in result from the phone's browser back to the app.
 * `attempt` makes each failure link unique, because the app handles a link once.
 */
export function appReturnUrl(code: string | null, attempt: string): string {
  return code ? `${APP_URL_SCHEME}://auth?code=${encodeURIComponent(code)}` : `${APP_URL_SCHEME}://auth?error=${encodeURIComponent(attempt)}`;
}

/** Reads a link made by appReturnUrl (null = not a sign-in link). */
export function parseAppReturnUrl(url: string | null | undefined): { code: string | null } | null {
  try {
    const parsed = new URL(url ?? "");
    if (parsed.protocol !== `${APP_URL_SCHEME}:` || parsed.hostname !== "auth") return null;
    return { code: validAuthCode(parsed.searchParams.get("code")) };
  } catch {
    return null;
  }
}
