"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, MapPinOff, Pause, Play, Smartphone, WifiOff } from "lucide-react";
import { isNativeApp, startNativeTracking } from "@/lib/native/app";
import { haversineMeters } from "@/lib/utilities/geo";
import { formatClock, timeAgo } from "@/lib/utilities/format";
import {
  clearPendingFix,
  keepScreenOn,
  readPendingFix,
  savePendingFix,
  sendFix,
  type PendingFix,
} from "@/lib/utilities/offline-location";
import { cn } from "@/lib/utils";

const MIN_INTERVAL_MS = 10_000;
const HEARTBEAT_MS = 60_000;
const MIN_MOVE_M = 15;

type ShareState = "starting" | "sharing" | "offline" | "denied" | "unavailable";

/**
 * Keeps the caller's position current while their SOS is open, so the
 * control centre and the rescue team see where the person is now (water can
 * force people to move). Sends after moving 15 m (at most every 10 s), plus
 * a heartbeat every minute. The caller can pause it.
 *
 * Without signal, GPS keeps recording (it needs no internet); the latest fix
 * is stored and sent with its real time as soon as a connection returns —
 * by this page or, on Android, by the service worker even if the tab closed.
 * The screen is kept on while sharing, because browsers stop web GPS when
 * the phone locks.
 */
export function LiveLocationShare({ reference, token }: { reference: string; token: string }) {
  const [state, setState] = useState<ShareState>("starting");
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [recordedAt, setRecordedAt] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const last = useRef<{ at: number; lat: number; lng: number } | null>(null);
  const latest = useRef<PendingFix | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, []);

  // Android app: a native background service tracks with the phone locked.
  // null until known (after mount), so tracking starts once, on the right engine.
  const [native, setNative] = useState<boolean | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform check after mount
    setNative(isNativeApp());
  }, []);

  useEffect(() => {
    // The web page keeps the screen on instead (browsers stop GPS when locked).
    if (paused || native !== false) return;
    return keepScreenOn(setScreenOn);
  }, [paused, native]);

  useEffect(() => {
    if (paused || native === null) return;
    if (!native && (typeof navigator === "undefined" || !("geolocation" in navigator) || !window.isSecureContext)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- capability check result
      setState("unavailable");
      return;
    }
    setState("starting");
    let alive = true;

    const deliver = async (fix: PendingFix) => {
      if (!navigator.onLine || !(await sendFix(fix))) {
        await savePendingFix(fix);
        if (alive) setState("offline");
        return false;
      }
      await clearPendingFix(fix.recordedAt);
      if (alive) {
        setState("sharing");
        setSentAt(new Date().toISOString());
      }
      return true;
    };

    // A fix recorded offline on an earlier visit: send it first.
    const stored = readPendingFix(reference);
    if (stored && stored.token === token) {
      latest.current = stored;
      void deliver(stored);
    }

    const onFix = (pos: { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number }) => {
      const now = Date.now();
      const { latitude, longitude, accuracy } = pos.coords;
      const fix: PendingFix = {
        ref: reference,
        token,
        latitude,
        longitude,
        accuracyM: Math.round(accuracy),
        recordedAt: new Date(Math.min(pos.timestamp || now, now)).toISOString(),
      };
      latest.current = fix;
      setRecordedAt(fix.recordedAt);
      const prev = last.current;
      const moved = prev ? haversineMeters({ lat: prev.lat, lng: prev.lng }, { lat: latitude, lng: longitude }) : Infinity;
      const due = !prev || now - prev.at >= HEARTBEAT_MS || (now - prev.at >= MIN_INTERVAL_MS && moved >= MIN_MOVE_M);
      if (!due) {
        // Still offline: keep the stored fix current so it is the newest one sent.
        if (!navigator.onLine) void savePendingFix(fix);
        return;
      }
      const sent = { at: now, lat: latitude, lng: longitude };
      last.current = sent;
      void deliver(fix).then((ok) => {
        // A failed send is retried after MIN_INTERVAL_MS, not the full heartbeat.
        if (!ok && last.current === sent) last.current = { ...sent, at: sent.at - HEARTBEAT_MS + MIN_INTERVAL_MS };
      });
    };

    let stopTracking: () => void = () => {};
    let beat: ReturnType<typeof setInterval> | undefined;
    if (native) {
      void startNativeTracking(
        (f) => onFix({ coords: f, timestamp: f.timestamp }),
        (code) => alive && setState(code),
      ).then(
        (stop) => {
          if (alive) stopTracking = stop;
          else stop();
        },
        () => alive && setState("unavailable"),
      );
      // Heartbeat: re-send the newest fix so the control centre sees the phone is alive.
      beat = setInterval(() => {
        if (latest.current && last.current && Date.now() - last.current.at >= HEARTBEAT_MS) {
          last.current = { ...last.current, at: Date.now() };
          void deliver({ ...latest.current });
        }
      }, HEARTBEAT_MS);
    } else {
      const id = navigator.geolocation.watchPosition(
        onFix,
        (err) => setState(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
      );
      stopTracking = () => navigator.geolocation.clearWatch(id);
      // Heartbeat: re-read the position even when the watch stays quiet.
      beat = setInterval(
        () => navigator.geolocation.getCurrentPosition(onFix, () => undefined, { maximumAge: 30_000, timeout: 20_000 }),
        HEARTBEAT_MS,
      );
    }
    // Signal is back: send the newest fix straight away, then a fresh one.
    const onOnline = () => {
      if (latest.current) void deliver(latest.current);
      last.current = null;
      if (!native) {
        navigator.geolocation.getCurrentPosition(onFix, () => undefined, { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 });
      }
    };
    const onOffline = () => setState("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      alive = false;
      stopTracking();
      clearInterval(beat);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [paused, reference, token, native]);

  const ok = !paused && state === "sharing";
  const offline = !paused && state === "offline";
  return (
    <div
      className={cn(
        "grid gap-1 rounded-xl px-3 py-2 text-xs",
        ok
          ? "bg-safe-soft text-safe-ink"
          : offline
            ? "bg-watch-soft text-watch-ink"
            : paused || state === "starting"
              ? "bg-muted text-muted-foreground"
              : "bg-high-soft text-high-ink",
      )}
      role="status"
      data-testid="live-location"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          {offline ? (
            <WifiOff className="size-4 shrink-0" aria-hidden />
          ) : ok || state === "starting" ? (
            <MapPin className="size-4 shrink-0" aria-hidden />
          ) : (
            <MapPinOff className="size-4 shrink-0" aria-hidden />
          )}
          {paused
            ? "Live location paused — the control centre sees your last position."
            : state === "sharing"
              ? `Sharing your live location with the control centre${sentAt ? ` · updated ${timeAgo(sentAt)}` : ""}`
              : state === "offline"
                ? `No connection — still recording your GPS${recordedAt ? ` (last fix ${formatClock(recordedAt)})` : ""}. It is sent automatically when you get signal.`
                : state === "starting"
                  ? "Starting live location…"
                  : state === "denied"
                    ? "Location permission denied — the control centre sees the position you sent."
                    : "Live location unavailable — the control centre sees the position you sent."}
        </span>
        {(state === "sharing" || state === "starting" || state === "offline" || paused) && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-1 rounded-md px-2 py-1 font-semibold hover:bg-black/5"
          >
            {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            {paused ? "Resume" : "Pause"}
          </button>
        )}
      </div>
      {!paused && (state === "sharing" || state === "offline") && (
        <span className="flex items-center gap-1.5 opacity-80">
          <Smartphone className="size-3.5 shrink-0" aria-hidden />
          {native
            ? "Location keeps updating even with the phone locked. Closing the notification or the app stops it."
            : screenOn
            ? "Screen kept on so your location keeps updating. Keep this page open."
            : "Keep this page open and the screen on — phones stop location updates when locked."}
        </span>
      )}
    </div>
  );
}
