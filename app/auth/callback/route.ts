import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { AUTH_NEXT_COOKIE } from "@/lib/auth/next-cookie";
import { homeForRole, safeRedirectPath } from "@/lib/auth/roles";
import { isMobileAppUserAgent, validAuthCode } from "@/lib/native/mobile-app";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Google sign-in returns here with a one-time code (PKCE). */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const next = jar.get(AUTH_NEXT_COOKIE)?.value;
  jar.set(AUTH_NEXT_COOKIE, "", { path: "/auth", maxAge: 0 });

  const home = await signIn(validAuthCode(request.nextUrl.searchParams.get("code")), request.headers.get("user-agent"));
  redirect(home ? safeRedirectPath(next, home) : "/auth/login?error=google");
}

/** Redeems the code; returns the user's home page, or null when it failed. */
async function signIn(code: string | null, userAgent: string | null): Promise<string | null> {
  if (!code || !isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth] Google sign-in failed", error?.message);
    return null;
  }
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  return homeForRole(profile?.role ?? "citizen", { mobileApp: isMobileAppUserAgent(userAgent) });
}
