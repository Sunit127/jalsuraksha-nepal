"use client";

import { useCallback, useEffect, useState } from "react";
import { isNativeApp, openNativeSettings } from "@/lib/native/app";
import { requestTestAlarm } from "@/lib/native/push";
import { BatteryCharging, BellRing, CheckCircle2, CircleAlert, Loader2, MoonStar, RefreshCcw, Siren, Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  disableFloodWatch,
  enableFloodWatch,
  floodWatchReady,
  floodWatchStatus,
  testFloodWatch,
  type FloodWatchStatus,
} from "@/lib/native/flood-watch";
import {
  iosNotificationsAllowed,
  isIosApp,
  makerGroup,
  openNotificationSettings,
  phoneSetupStatus,
  requestIgnoreBattery,
  type PhoneSetupStatus,
} from "@/lib/native/phone-setup";
import { cn } from "@/lib/utils";

const MAKER_NAME = { xiaomi: "Xiaomi / Redmi / POCO", oppo: "OPPO / realme / OnePlus", vivo: "vivo", huawei: "Huawei / Honor", samsung: "Samsung" };

/**
 * Android and iOS apps: a checklist that makes sure flood alarms ring with the
 * app closed. Android: notifications on, the "Flood alarms" channel loud, no
 * battery optimisation, plus the extra step some phone makers need. iPhone:
 * notifications on, plus the settings iOS doesn't let apps read (sounds, Time
 * Sensitive, the silent switch); without Apple push, the background flood watch
 * is turned on here. Renders nothing in a browser. With
 * `onlyWhenNeeded` it hides once everything is fixed.
 */
export function PhoneSetupCard({ onlyWhenNeeded = false, className }: { onlyWhenNeeded?: boolean; className?: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<PhoneSetupStatus | null>(null);
  const [native, setNative] = useState(false);
  const [ios, setIos] = useState(false);
  const [iosAllowed, setIosAllowed] = useState<boolean | null>(null);
  const [watch, setWatch] = useState<FloodWatchStatus | null>(null);
  const [test, setTest] = useState<"idle" | "sending" | "ok" | "unavailable" | "failed">("idle");

  const refresh = useCallback(() => {
    void phoneSetupStatus().then(setStatus);
    void iosNotificationsAllowed().then(setIosAllowed);
    void floodWatchStatus().then(setWatch);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only check
    setNative(isNativeApp());
    setIos(isIosApp());
    refresh();
    // Coming back from the phone's settings: check again.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  // Older Android builds have no PhoneSetup plugin: still offer the test and the tips.
  if (!native || (onlyWhenNeeded && (ios ? iosAllowed === null && !watch : !status))) return null;
  const allGood = watch ? floodWatchReady(watch) : ios ? iosAllowed === true : status ? status.notifications && status.alarmChannel && status.battery : false;
  if (onlyWhenNeeded && allGood) return null;
  const maker = makerGroup(status?.manufacturer ?? "");

  const runTest = async () => {
    setTest("sending");
    setTest(watch ? await testFloodWatch() : await requestTestAlarm());
  };

  const items = watch
    ? [
        {
          ok: watch.enabled && watch.running,
          icon: Siren,
          label: t("account.setup.watch"),
          // iOS asks for each permission once; after a refusal only Settings can change it.
          fix: watch.location === "denied" ? t("account.setup.openSettings") : t("account.setup.watchFix"),
          action: watch.location === "denied" ? openNativeSettings : () => enableFloodWatch().then((s) => s && setWatch(s)),
        },
        ...(watch.enabled
          ? [{ ok: watch.notifications, icon: BellRing, label: t("account.setup.notifications"), fix: t("account.setup.openSettings"), action: openNativeSettings }]
          : []),
      ]
    : ios
    ? iosAllowed === null
      ? []
      : [{ ok: iosAllowed, icon: BellRing, label: t("account.setup.notifications"), fix: t("account.setup.openSettings"), action: openNativeSettings }]
    : !status ? [] : [
    { ok: status.notifications, icon: BellRing, label: t("account.setup.notifications"), fix: t("account.setup.notificationsFix"), action: () => openNotificationSettings(false) },
    { ok: status.alarmChannel, icon: BellRing, label: t("account.setup.channel"), fix: t("account.setup.channelFix"), action: () => openNotificationSettings(true) },
    { ok: status.battery, icon: BatteryCharging, label: t("account.setup.battery"), fix: t("account.setup.batteryFix"), action: requestIgnoreBattery },
    // Advisory: only matters for people who use Do Not Disturb, so it never counts against "ready".
    ...(status.dndBypass === undefined || onlyWhenNeeded
      ? []
      : [{ ok: status.dndBypass, icon: MoonStar, label: t("account.setup.dnd"), fix: t("account.setup.dndFix"), action: () => openNotificationSettings(true), advisory: true }]),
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
      {items.length > 0 && <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.label} className="flex items-center justify-between gap-2 rounded-xl bg-card px-3 py-2 text-sm">
            <span className="flex items-center gap-2">
              {item.ok ? (
                <CheckCircle2 className="size-4 shrink-0 text-safe-ink" aria-hidden />
              ) : (
                <CircleAlert className={cn("size-4 shrink-0", "advisory" in item ? "text-high-ink" : "text-danger-ink")} aria-hidden />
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
      </ul>}
      <div className="grid gap-2 rounded-xl bg-card px-3 py-3 text-sm">
        <p className="text-muted-foreground">{t(watch ? "account.setup.watchTestHint" : "account.setup.testHint")}</p>
        <Button onClick={() => void runTest()} disabled={test === "sending"} className="justify-self-start">
          {test === "sending" ? <Loader2 className="animate-spin" /> : <Siren />} {t("account.setup.test")}
        </Button>
        {test !== "idle" && test !== "sending" && (
          <p role="status" className={cn("font-medium", test === "ok" ? "text-safe-ink" : "text-danger-ink")}>
            {test === "ok" ? t(watch ? "account.setup.watchTestSent" : "account.setup.testSent") : test === "unavailable" ? t(watch ? "account.setup.watchTestOff" : "account.setup.testUnavailable") : t("account.setup.testFailed")}
          </p>
        )}
        {test === "ok" && <p className="text-xs text-muted-foreground">{t(watch ? "account.setup.watchMissed" : ios ? "account.setup.testMissedIos" : "account.setup.testMissed")}</p>}
      </div>
      {watch ? (
        <div className="grid gap-1 rounded-xl bg-card px-3 py-2 text-sm">
          <p className="font-semibold">{t("account.setup.iosTitle")}</p>
          <p className="font-medium text-high-ink">{t("account.setup.watchKeepOpen")}</p>
          <p className="text-muted-foreground">{t("account.setup.watchHow")}</p>
          {watch.enabled && watch.location !== "always" && (
            <p className="text-muted-foreground">{t("account.setup.watchAlways")}</p>
          )}
          {watch.enabled && !onlyWhenNeeded && (
            <Button
              variant="outline"
              size="sm"
              className="mt-1 justify-self-start"
              onClick={() => void disableFloodWatch().then((s) => s && setWatch(s))}
            >
              {t("account.setup.watchOff")}
            </Button>
          )}
        </div>
      ) : ios ? (
        <div className="rounded-xl bg-card px-3 py-2 text-sm">
          <p className="font-semibold">{t("account.setup.iosTitle")}</p>
          <p className="text-muted-foreground">{t("account.setup.ios")}</p>
          <p className="mt-1 font-medium text-high-ink">{t("account.setup.iosSilent")}</p>
        </div>
      ) : (maker !== "other" || !allGood) && (
        <div className="rounded-xl bg-card px-3 py-2 text-sm">
          {maker !== "other" && (
            <p className="font-semibold">{t("account.setup.makerTitle", { maker: MAKER_NAME[maker] })}</p>
          )}
          <p className="text-muted-foreground">{t(`account.setup.maker.${maker}`)}</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t(ios ? "account.setup.locationIos" : "account.setup.location")}</p>
      <Button variant="outline" size="sm" className="justify-self-start" onClick={refresh}>
        <RefreshCcw /> {t("account.setup.recheck")}
      </Button>
    </section>
  );
}
