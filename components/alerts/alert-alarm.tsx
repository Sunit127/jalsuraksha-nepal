"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import {
  ackAlert,
  broadcastAcks,
  needsAlarm,
  onAcksChanged,
  readAcks,
  severityRank,
  writeAcks,
  type AlarmAcks,
} from "@/lib/utilities/alarm-acks";
import {
  alarmPlaying,
  alarmSoundUnlocked,
  probeAlarmSound,
  startAlarm,
  stopAlarm,
  unlockAlarmSound,
} from "@/lib/utilities/alarm-sound";
import { useI18n } from "@/components/i18n/i18n-provider";
import { formatClock } from "@/lib/utilities/format";
import { cn } from "@/lib/utils";
import type { Alert } from "@/types/domain";

const VIBRATE_MS = 1500;

const TONE: Record<Alert["severity"], string> = {
  danger: "bg-danger",
  high: "bg-high-strong",
  watch: "bg-watch",
  info: "bg-info",
};

function canVibrate(): boolean {
  if (!("vibrate" in navigator) || document.visibilityState !== "visible") return false;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return activation ? activation.hasBeenActive : true;
}

/**
 * The browser blocked the siren (no tap yet on this visit). If notifications
 * are allowed, show a system notification instead: it makes the phone's alert
 * sound and vibrate with no tap needed. Same tag as the push, so the two
 * replace each other instead of stacking.
 */
function notifyInstead(alert: Alert, title: string) {
  if (!("Notification" in window) || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker
    .getRegistration("/")
    .then((reg) =>
      reg?.showNotification(title, {
        body: alert.description.length > 180 ? `${alert.description.slice(0, 180)}…` : alert.description,
        tag: `alert:${alert.id}`,
        requireInteraction: true,
        silent: false,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: { url: `/citizen/alerts?alert=${alert.id}` },
      } as NotificationOptions),
    )
    .catch(() => undefined);
}

function notificationsAllowed(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

/** Alert a lock-screen notification opened this page for (`?alert=<id>`). */
function openedAlertId(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("alert");
  } catch {
    return null;
  }
}

/**
 * Full-screen alarm for alerts published by the control centre or raised by
 * DHM river gauges. It sounds a loud looping siren (and vibrates) until the
 * person closes it, and rings again if the same alert escalates.
 *
 * - Alerts that arrive while the app is closed ring the next time it opens.
 * - If the siren is blocked or paused (phone locked, call, background tab) it
 *   retries as soon as the page is visible again.
 * - On a device's first visit the alerts already active are treated as seen,
 *   except the one a push notification opened the app for.
 *
 * `ready` = the alert list reflects the server (don't initialise before).
 */
export function AlertAlarm({ alerts, ready = true }: { alerts: Alert[]; ready?: boolean }) {
  const [acks, setAcks] = useState<AlarmAcks | null>(null);
  const { t, timeAgo, num } = useI18n();
  const [soundOn, setSoundOn] = useState(false);
  const [unlocked, setUnlocked] = useState(true);
  const [silenced, setSilenced] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const ringRef = useRef<(() => void) | null>(null);
  const currentRef = useRef<Alert | null>(null);

  useEffect(() => {
    if (!ready || acks) return;
    let initial = readAcks();
    if (!initial) {
      const opened = openedAlertId();
      initial = {};
      for (const a of alerts) if (a.id !== opened) initial = ackAlert(initial, a);
      writeAcks(initial);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once the data is ready
    setAcks(initial);
  }, [ready, acks, alerts]);

  // Closed in another tab or by another alarm on this page.
  useEffect(() => onAcksChanged(setAcks), []);

  // Sound needs a user gesture first; any tap or key press in the app unlocks
  // it (and starts a blocked siren straight away).
  useEffect(() => {
    // No tap needed where the browser already allows sound.
    void probeAlarmSound().then((ok) => setUnlocked(ok || alarmSoundUnlocked() || notificationsAllowed()));
    const unlock = () => {
      if (ringRef.current) ringRef.current();
      else unlockAlarmSound();
      setTimeout(() => setUnlocked(alarmSoundUnlocked() || notificationsAllowed()), 300);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener("touchend", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchend", unlock);
    };
  }, []);

  const pending = acks ? alerts.filter((a) => needsAlarm(a, acks)) : [];
  // Most severe first, then newest.
  pending.sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || Date.parse(b.created_at) - Date.parse(a.created_at));
  const current = pending[0] ?? null;
  const ringKey = current ? `${current.id}:${current.severity}` : null;
  const urgent = current?.severity === "danger" || current?.severity === "high";
  const escalated = Boolean(current && acks && acks[current.id] !== undefined);
  const severityName = current ? t(`common.severity.${current.severity}`) : "";
  const title = current ? t("alerts.notificationTitle", { severity: severityName, title: current.title }) : "";
  const body = current?.description ?? "";
  useEffect(() => {
    currentRef.current = current;
  });

  // Siren loops until closed; vibration repeats alongside it. Whenever the
  // page comes back (unlocked phone, focused tab) a stopped siren restarts.
  useEffect(() => {
    if (!ringKey) return;
    let alive = true;
    let notified = false;
    const ring = () => {
      if (!alive || silenced === ringKey) return;
      void startAlarm(urgent, { title, body, onSilenced: () => alive && setSilenced(ringKey) }).then((on) => {
        if (!alive) return;
        setSoundOn(on);
        if (!on && !notified && currentRef.current) {
          notified = true;
          notifyInstead(currentRef.current, title);
        }
      });
    };
    ringRef.current = ring;
    ring();
    const tick = () => {
      // Browsers only allow vibration after the person has tapped the page.
      if (canVibrate()) navigator.vibrate?.([400, 150, 400]);
      setSoundOn(alarmPlaying());
    };
    tick();
    const t = setInterval(tick, VIBRATE_MS);
    const resume = () => {
      if (document.visibilityState === "visible") ring();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    closeRef.current?.focus();
    return () => {
      alive = false;
      ringRef.current = null;
      clearInterval(t);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      stopAlarm();
      if ("vibrate" in navigator) navigator.vibrate?.(0);
    };
  }, [ringKey, urgent, title, body, silenced]);

  if (!current) {
    if (unlocked || !acks) return null;
    return (
      <button
        type="button"
        onClick={() => unlockAlarmSound()}
        className="fixed inset-x-0 bottom-20 z-50 mx-auto flex w-fit items-center gap-2 rounded-full bg-danger px-4 py-2 text-xs font-bold text-white shadow-lg"
        data-testid="enable-siren"
      >
        <Volume2 className="size-4" aria-hidden /> {t("alerts.alarm.enableSiren")}
      </button>
    );
  }

  function close() {
    if (!acks || !current) return;
    // Only the alert on screen: any other pending alert rings next.
    const next = ackAlert(acks, current);
    broadcastAcks(next);
    setAcks(next);
    setSilenced(null);
  }

  const area = [current.municipality, current.district, current.river_basin].filter(Boolean).join(" · ");
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alert-alarm-title"
      aria-describedby="alert-alarm-body"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
      data-testid="alert-alarm"
    >
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl bg-card shadow-2xl">
        <div className={cn("flex items-center gap-3 px-5 py-4 text-white", TONE[current.severity])}>
          <BellRing className="size-8 shrink-0 animate-bounce" aria-hidden />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest">
              {escalated ? t("alerts.alarm.raised", { severity: severityName }) : t("alerts.alarm.kind", { severity: severityName })}
            </p>
            <h2 id="alert-alarm-title" className="text-lg font-extrabold leading-tight">
              {current.title}
            </h2>
          </div>
        </div>
        <div className="grid gap-3 px-5 py-4">
          <p id="alert-alarm-body" className="text-sm whitespace-pre-line">
            {current.description}
          </p>
          <p className="text-xs text-muted-foreground">
            {area && `${area} · `}
            {current.source} · {num(formatClock(current.created_at))} {t("common.npt")} ({timeAgo(current.created_at)})
          </p>
          {!soundOn &&
            (silenced === ringKey ? (
              <p className="flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                <VolumeX className="size-4 shrink-0" aria-hidden /> {t("alerts.alarm.silenced")}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                <Volume2 className="size-4 shrink-0" aria-hidden /> {t("alerts.alarm.tapToSound")}
              </p>
            ))}
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className="h-12 rounded-xl bg-foreground text-base font-bold text-background active:scale-[.98]"
          >
            {t("alerts.alarm.stop")}
          </button>
          <div className="flex items-center justify-between text-xs">
            <Link href="/citizen/alerts" onClick={close} className="font-semibold text-primary">
              {t("alerts.alarm.viewAll")}
            </Link>
            {pending.length > 1 && <span className="text-muted-foreground">{t("alerts.alarm.more", { count: pending.length - 1 })}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
