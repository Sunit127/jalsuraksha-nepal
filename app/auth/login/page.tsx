import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Siren } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { getSessionContext } from "@/lib/auth/session";
import { isGoogleSignInEnabled } from "@/lib/auth/google";
import { isMobileAppUserAgent } from "@/lib/native/mobile-app";
import { homeForRole, safeRedirectPath } from "@/lib/auth/roles";
import { DEMO_MODE } from "@/lib/supabase/env";
import { DEMO_ACCOUNTS } from "@/lib/auth/demo-accounts";
import { smsDeliveryMode } from "@/lib/services/sms-delivery";
import { getT } from "@/lib/i18n/server";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { LoginPanel } from "./login-panel";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/auth/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;

  const [session, { t }, googleEnabled, h] = await Promise.all([
    getSessionContext(),
    getT(),
    isGoogleSignInEnabled(),
    headers(),
  ]);
  const mobileApp = isMobileAppUserAgent(h.get("user-agent"));
  if (session.userId && !session.isAnonymous) {
    redirect(safeRedirectPath(next, homeForRole(session.role, { mobileApp })));
  }

  const demoAccounts = DEMO_MODE
    ? Object.entries(DEMO_ACCOUNTS)
        .filter(([, a]) => !mobileApp || a.role === "citizen" || a.role === "rescue")
        .map(([key, a]) => ({
        key,
        label: a.label,
        description: a.description,
      }))
    : [];

  return (
    <div className="safe-top flex min-h-dvh flex-col bg-navy">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
        <Link href={mobileApp ? "/citizen" : "/"} aria-label={t("common.appHome")}>
          <Logo inverted />
        </Link>
        <div className="flex items-center gap-1">
          <LanguageSwitcher className="text-slate-200 hover:bg-white/10 hover:text-white" />
          <Link
            href={mobileApp ? "/citizen" : "/"}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="size-4" /> {t(mobileApp ? "account.login.skip" : "account.login.home")}
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-10 sm:items-center">
        <div className="w-full max-w-md">
          <Link
            href="/citizen/sos"
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-danger px-5 py-4 font-semibold text-white shadow-lg shadow-red-950/40 transition hover:bg-danger/90"
          >
            <span className="flex items-center gap-3">
              <Siren className="size-6" aria-hidden />
              <span>
                {t("account.login.danger")}
                <span className="block text-sm font-normal text-white">{t("account.login.dangerHint")}</span>
              </span>
            </span>
            <span className="label-caps rounded-md bg-black/20 px-2 py-1">SOS</span>
          </Link>

          <LoginPanel next={next} googleEnabled={googleEnabled} googleFailed={params.error === "google"} demoAccounts={demoAccounts} demoMode={DEMO_MODE} smsMode={smsDeliveryMode(process.env)} />
        </div>
      </main>
    </div>
  );
}
