"use client";

import { useCallback, useEffect, useState } from "react";
import { BatteryCharging, BellRing, CheckCircle2, CircleAlert, RefreshCcw, Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  makerGroup,
  openNotificationSettings,
  phoneSetupStatus,
  requestIgnoreBattery,
  type PhoneSetupStatus,
} from "@/lib/native/phone-setup";
import { cn } from "@/lib/utils";

const MAKER_NAME = { xiaomi: "Xiaomi / Redmi / POCO", oppo: "OPPO / realme / OnePlus", vivo: "vivo", huawei: "Huawei / Honor", samsung: "Samsung" };

/**
 * Android app only: a checklist that makes sure flood alarms ring with the app
 * closed (notifications on, the "Flood alarms" channel loud, no battery
 * optimisation), plus the extra step some phone makers need. Renders nothing
 * in a browser. With `onlyWhenNeeded` it hides once everything is fixed.
 */
export function PhoneSetupCard({ onlyWhenNeeded = false, className }: { onlyWhenNeeded?: boolean; className?: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<PhoneSetupStatus | null>(null);

  const refresh = useCallback(() => {
    void phoneSetupStatus().then(setStatus);
  }, []);

  useEffect(() => {
    refresh();
    // Coming back from Android settings: check again.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  if (!status) return null;
  const allGood = status.notifications && status.alarmChannel && status.battery;
  if (onlyWhenNeeded && allGood) return null;
  const maker = makerGroup(status.manufacturer);

  const items = [
    { ok: status.notifications, icon: BellRing, label: t("account.setup.notifications"), fix: t("account.setup.notificationsFix"), action: () => openNotificationSettings(false) },
    { ok: status.alarmChannel, icon: BellRing, label: t("account.setup.channel"), fix: t("account.setup.channelFix"), action: () => openNotificationSettings(true) },
    { ok: status.battery, icon: BatteryCharging, label: t("account.setup.battery"), fix: t("account.setup.batteryFix"), action: requestIgnoreBattery },
  ];

  return (
    <section
      className={cn("grid gap-3 rounded-2xl border p-4", allGood ? "border-safe/40 bg-safe-soft" : "border-high/50 bg-high-soft", className)}
      aria-labelledby="phone-setup-title"
    >
      <div className="flex items-start gap-2">
        <Smartphone className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <h2 id="phone-setup-title" className="font-semibold">{t("account.setup.title")}</h2>
          <p className="text-sm text-muted-foreground">{allGood ? t("account.setup.ready") : t("account.setup.intro")}</p>
        </div>
      </div>
      <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-2 rounded-xl bg-card px-3 py-2 text-sm">
            <span className="flex items-center gap-2">
              {item.ok ? (
                <CheckCircle2 className="size-4 shrink-0 text-safe-ink" aria-hidden />
              ) : (
                <CircleAlert className="size-4 shrink-0 text-danger-ink" aria-hidden />
              )}
              {item.label}
            </span>
            {!item.ok && (
              <Button size="sm" onClick={() => void item.action()}>
                {item.fix}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {(maker !== "other" || !allGood) && (
        <div className="rounded-xl bg-card px-3 py-2 text-sm">
          {maker !== "other" && (
            <p className="font-semibold">{t("account.setup.makerTitle", { maker: MAKER_NAME[maker] })}</p>
          )}
          <p className="text-muted-foreground">{t(`account.setup.maker.${maker}`)}</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("account.setup.location")}</p>
      <Button variant="outline" size="sm" className="justify-self-start" onClick={refresh}>
        <RefreshCcw /> {t("account.setup.recheck")}
      </Button>
    </section>
  );
}
