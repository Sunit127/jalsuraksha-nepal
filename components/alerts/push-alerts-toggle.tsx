"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  disablePushAlerts,
  enablePushAlerts,
  readPushState,
  refreshPushSubscription,
  type PushState,
} from "@/lib/utilities/push-alerts";
import { useI18n } from "@/components/i18n/i18n-provider";
import { cn } from "@/lib/utils";

/**
 * Opt-in for lock-screen flood alerts.
 * - "card": a prominent prompt (citizen home); hidden once alerts are on.
 * - "inline": a compact status line with on/off (alerts page).
 */
export function PushAlertsToggle({ variant, className }: { variant: "card" | "inline"; className?: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    let alive = true;
    // Wait for the page-load refresh (it may silently restore alerts).
    void refreshPushSubscription()
      .then(readPushState)
      .then((s) => {
        if (alive) setState(s);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    try {
      const next = await enablePushAlerts();
      setState(next);
      if (next === "on") toast.success(t("alerts.push.on"));
      else if (next === "denied") toast.error(t("alerts.push.blocked"));
      else if (next === "off") toast.error(t("alerts.push.failed"));
    } catch {
      toast.error(t("alerts.push.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setState(await disablePushAlerts().finally(() => setBusy(false)));
  }

  if (state === null || state === "unsupported") return null;

  if (variant === "card") {
    if (state === "on") return null;
    return (
      <section
        className={cn("rounded-2xl border-2 border-danger/40 bg-danger-soft p-4 text-danger-ink", className)}
        data-testid="push-card"
      >
        <p className="flex items-center gap-2 font-bold">
          <BellRing className="size-5 shrink-0" aria-hidden /> {t("alerts.push.cardTitle")}
        </p>
        {state === "needs-install" ? (
          <p className="mt-1 flex items-start gap-1.5 text-sm">
            <Smartphone className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("alerts.push.iphoneInstall")}
          </p>
        ) : state === "denied" ? (
          <p className="mt-1 text-sm">{t("alerts.push.blocked")}</p>
        ) : (
          <>
            <p className="mt-1 text-sm">{t("alerts.push.explain")}</p>
            <button
              type="button"
              onClick={() => void turnOn()}
              disabled={busy}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-danger font-bold text-white disabled:opacity-70"
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
              {t("alerts.push.turnOn")}
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2 text-xs", className)} data-testid="push-inline">
      {state === "on" ? (
        <>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <BellRing className="size-3.5 shrink-0" aria-hidden /> {t("alerts.push.on")}
          </span>
          <button type="button" onClick={() => void turnOff()} disabled={busy} className="font-semibold text-primary">
            {t("alerts.push.turnOff")}
          </button>
        </>
      ) : state === "denied" ? (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <BellOff className="size-3.5 shrink-0" aria-hidden /> {t("alerts.push.blockedInline")}
        </span>
      ) : state === "needs-install" ? (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Smartphone className="size-3.5 shrink-0" aria-hidden /> {t("alerts.push.iphoneInline")}
        </span>
      ) : (
        <button type="button" onClick={() => void turnOn()} disabled={busy} className="flex items-center gap-1.5 font-semibold text-primary">
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <BellRing className="size-3.5" aria-hidden />}
          {t("alerts.push.turnOnInline")}
        </button>
      )}
    </div>
  );
}
