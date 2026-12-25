"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, MapPinOff, Pause, Play } from "lucide-react";
import { isNativeApp, nativePostJson, startNativeTracking } from "@/lib/native/app";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { haversineMeters } from "@/lib/utilities/geo";
import { timeAgo } from "@/lib/utilities/format";
import { cn } from "@/lib/utils";

const MIN_INTERVAL_MS = 15_000;
const HEARTBEAT_MS = 60_000;
const MIN_MOVE_M = 25;

type Fix = { latitude: number; longitude: number; accuracy: number; heading?: number | null; speed?: number | null };

async function sendTeamLocation({ latitude, longitude, accuracy, heading, speed }: Fix): Promise<boolean> {
  const body = { latitude, longitude, accuracyM: accuracy, headingDeg: heading ?? null, speedMps: speed ?? null };
  if (isNativeApp()) {
    // Native requests keep working with the phone locked or in Maps, but carry no cookies.
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    if (!data.session) return false;
    return (await nativePostJson("/api/rescue/location", body, { Authorization: `Bearer ${data.session.access_token}` })) === 200;
  }
  const res = await fetch("/api/rescue/location", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}

type ShareState = "starting" | "sharing" | "paused" | "denied" | "unavailable";

/**
 * Shares the team's GPS position during an active mission so the person in
 * need and the control centre can see the team approaching. Sends after
 * moving 25 m (at most every 15 s), plus a heartbeat every minute so the
 * position never looks stale while the team is stationary. The apps keep
 * sending with the phone locked or while the crew navigates in Maps; a browser
 * stops when its page is hidden.
 */
export function LocationShare({ active }: { active: boolean }) {
  const [state, setState] = useState<ShareState>("starting");
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const last = useRef<{ at: number; lat: number; lng: number } | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!active || paused) return;
    const native = isNativeApp();
    if (!native && (typeof navigator === "undefined" || !("geolocation" in navigator) || !window.isSecureContext)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- capability check result
      setState("unavailable");
      return;
    }
    setState("starting");
    let alive = true;
    let latest: Fix | null = null;
    const send = (fix: Fix) => {
      const now = Date.now();
      latest = fix;
      const { latitude, longitude } = fix;
      const prev = last.current;
      const moved = prev ? haversineMeters({ lat: prev.lat, lng: prev.lng }, { lat: latitude, lng: longitude }) : Infinity;
      const due = !prev || now - prev.at >= HEARTBEAT_MS || (now - prev.at >= MIN_INTERVAL_MS && moved >= MIN_MOVE_M);
      if (!due) return;
      const sent = { at: now, lat: latitude, lng: longitude };
      last.current = sent;
      // A failed send is retried after MIN_INTERVAL_MS, not the full heartbeat.
      const retryNextFix = () => {
        if (last.current === sent) last.current = { ...sent, at: sent.at - HEARTBEAT_MS + MIN_INTERVAL_MS };
      };
      sendTeamLocation(fix)
        .then((ok) => {
          if (ok) {
            setState("sharing");
            setSentAt(new Date().toISOString());
          } else retryNextFix();
        })
        .catch(retryNextFix);
    };
    if (native) {
      let stop: () => void = () => {};
      void startNativeTracking(send, (code) => alive && setState(code), {
        title: "Sharing your team's location",
        message: "The person you are rescuing sees you coming until the mission ends.",
      }).then(
        (s) => {
          if (alive) stop = s;
          else s();
        },
        () => alive && setState("unavailable"),
      );
      // Standing still gives no new fix: repeat the last one.
      const beat = setInterval(() => latest && send(latest), HEARTBEAT_MS);
      return () => {
        alive = false;
        stop();
        clearInterval(beat);
      };
    }
    const onPosition = (pos: GeolocationPosition) => send(pos.coords);
    const id = navigator.geolocation.watchPosition(onPosition, (err) => setState(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"), {
      enableHighAccuracy: true,
      maximumAge: 10_000,
      timeout: 30_000,
    });
    // Heartbeat: re-read the position even when the watch stays quiet.
    const beat = setInterval(() => navigator.geolocation.getCurrentPosition(onPosition, () => undefined, { maximumAge: 30_000, timeout: 20_000 }), HEARTBEAT_MS);
    return () => {
      navigator.geolocation.clearWatch(id);
      clearInterval(beat);
    };
  }, [active, paused]);

  if (!active) return null;
  const shownState: ShareState = paused ? "paused" : state;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs",
        shownState === "sharing" ? "bg-safe-soft text-safe-ink" : shownState === "starting" ? "bg-muted text-muted-foreground" : "bg-high-soft text-high-ink",
      )}
      role="status"
    >
      <span className="flex items-center gap-1.5">
        {shownState === "sharing" || shownState === "starting" ? <MapPin className="size-3.5" aria-hidden /> : <MapPinOff className="size-3.5" aria-hidden />}
        {shownState === "sharing" && <>Sharing live location with the person in need and the control centre{sentAt ? ` · sent ${timeAgo(sentAt)}` : ""}</>}
        {shownState === "starting" && "Getting your GPS position to share with the person in need…"}
        {shownState === "paused" && "Location sharing paused — the person in need can't see you approaching."}
        {shownState === "denied" && "Location permission denied — allow it so the person in need can see you approaching."}
        {shownState === "unavailable" && "Location sharing unavailable on this device/connection (needs GPS and https)."}
      </span>
      {(shownState === "sharing" || shownState === "paused" || shownState === "starting") && (
        <button type="button" onClick={() => setPaused((p) => !p)} className="flex cursor-pointer items-center gap-1 font-semibold underline">
          {paused ? <Play className="size-3" aria-hidden /> : <Pause className="size-3" aria-hidden />} {paused ? "Resume" : "Pause"}
        </button>
      )}
    </div>
  );
}
