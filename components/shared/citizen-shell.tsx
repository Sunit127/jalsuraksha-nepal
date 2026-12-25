"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { House, LifeBuoy, Map, CircleUserRound, Siren, TriangleAlert, WifiOff, LogIn } from "lucide-react";
import { AlertAlarm } from "@/components/alerts/alert-alarm";
import { Logo } from "@/components/shared/logo";
import { useCitizenData } from "@/components/shared/citizen-data";
import { SimulationBanner } from "@/components/shared/simulation-banner";
import { useI18n } from "@/components/i18n/i18n-provider";
import { SosUpdateToasts } from "@/components/sos/sos-update-toasts";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { cn } from "@/lib/utils";

const NAV: { href: string; label: "home" | "map" | "sos" | "report" | "profile"; icon: typeof House; sos?: boolean }[] = [
  { href: "/citizen", label: "home", icon: House },
  { href: "/citizen/map", label: "map", icon: Map },
  { href: "/citizen/sos", label: "sos", icon: Siren, sos: true },
  { href: "/citizen/report", label: "report", icon: TriangleAlert },
  { href: "/citizen/profile", label: "profile", icon: CircleUserRound },
];

/** Re-render every 30 s so "x minutes ago" labels stay fresh. */
function useTick(ms = 30_000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function OfflineBanner() {
  const { online, fromCache, lastSync } = useCitizenData();
  const { t, timeAgo } = useI18n();
  useTick();
  if (online && !fromCache) return null;
  return (
    <div role="status" className="flex items-center gap-2 bg-slate-900 px-4 py-2 text-xs text-white">
      <WifiOff className="size-4 shrink-0 text-amber-300" aria-hidden />
      <span className="font-semibold tracking-wide">{t("common.offlineMode")}</span>
      <span className="text-slate-300">
        {t("common.lastSynced", { when: lastSync ? timeAgo(lastSync) : t("common.unknown") })}
      </span>
    </div>
  );
}

export function CitizenShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, online, realtime, dataMode, alerts } = useCitizenData();
  const { t } = useI18n();
  const signedIn = session.userId && !session.isAnonymous;
  const fullBleed = pathname === "/citizen/map" || pathname === "/citizen/route";

  return (
    <div className="min-h-dvh bg-slate-200/70">
      <div className="relative mx-auto flex min-h-dvh max-w-md flex-col bg-background shadow-xl shadow-slate-300/50">
        <header className="safe-top sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
          <div className="flex h-14 items-center justify-between gap-2 px-4">
            <Link href="/citizen" aria-label={t("common.appHome")}>
              <Logo />
            </Link>
            <div className="flex items-center gap-1.5">
              <LanguageSwitcher className="px-1.5 text-xs" />
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide",
                  online && realtime === "live" ? "bg-safe-soft text-safe-ink" : "bg-muted text-muted-foreground",
                )}
                title={online ? t("common.receivingLive") : t("common.noConnection")}
              >
                <span className={cn("size-1.5 rounded-full", online && realtime === "live" ? "bg-safe" : "bg-muted-foreground")} />
                {online ? (realtime === "live" ? t("common.live") : t("common.connecting")) : t("common.offline")}
              </span>
              {signedIn ? (
                <Link
                  href="/citizen/profile"
                  className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                  aria-label={t("common.myProfile")}
                >
                  {(session.name ?? "U").slice(0, 1).toUpperCase()}
                </Link>
              ) : (
                <Link
                  href={`/auth/login?next=${encodeURIComponent(pathname)}`}
                  className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-accent"
                >
                  <LogIn className="size-4" aria-hidden /> {t("common.signIn")}
                </Link>
              )}
            </div>
          </div>
          {session.role === "rescue" && (
            <Link href="/rescue" className="flex items-center justify-center gap-2 bg-navy px-4 py-2 text-sm font-semibold text-white">
              <LifeBuoy className="size-4" aria-hidden />
              {t("account.profile.workspace", { role: t("account.profile.role.rescue") })}
            </Link>
          )}
          <OfflineBanner />
          {dataMode === "simulation" && <SimulationBanner />}
        </header>

        <main className={cn("flex-1", fullBleed ? "" : "px-4 pt-4 pb-28")}>{children}</main>

        <AlertAlarm alerts={alerts} />
        <SosUpdateToasts />

        <nav
          aria-label={t("common.nav.main")}
          className="safe-bottom fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t bg-card/95 backdrop-blur"
        >
          <ul className="grid h-16 grid-cols-5 items-end">
            {NAV.map((item) => {
              const active =
                item.href === "/citizen" ? pathname === "/citizen" : pathname.startsWith(item.href);
              if (item.sos) {
                return (
                  <li key={item.href} className="flex justify-center">
                    <Link
                      href={item.href}
                      aria-label={t("common.nav.emergencySos")}
                      aria-current={active ? "page" : undefined}
                      className="-mt-6 mb-1.5 flex size-16 flex-col items-center justify-center rounded-full border-4 border-card bg-danger text-white shadow-lg shadow-red-900/30 transition active:scale-95"
                    >
                      <item.icon className="size-6" aria-hidden />
                      <span className="text-[10px] font-bold tracking-wider">SOS</span>
                    </Link>
                  </li>
                );
              }
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
                      active && "text-primary",
                    )}
                  >
                    <item.icon className={cn("size-5", active && "stroke-[2.4]")} aria-hidden />
                    {t(`common.nav.${item.label}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
