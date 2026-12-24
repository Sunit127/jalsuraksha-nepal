import type { Metadata } from "next";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { getT } from "@/lib/i18n/server";
import { appReturnUrl, validAuthCode } from "@/lib/native/mobile-app";
import { OpenApp } from "./open-app";

export const metadata: Metadata = { title: "Sign in", robots: { index: false }, referrer: "no-referrer" };

/**
 * Shown in the phone's browser after Google sign-in: sends the person back to
 * the app. The button is the fallback for browsers that block the automatic jump.
 */
export default async function AppReturnPage({ searchParams }: PageProps<"/auth/app-return">) {
  const [{ code }, { t }] = await Promise.all([searchParams, getT()]);
  const href = appReturnUrl(validAuthCode(code), crypto.randomUUID());
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-navy p-6 text-center text-white">
      <Logo inverted />
      <p className="max-w-xs text-slate-200">{t("account.login.returnHint")}</p>
      <Button asChild size="xl">
        <a href={href}>{t("account.login.returnToApp")}</a>
      </Button>
      <OpenApp href={href} />
    </main>
  );
}
