"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { floodWatchAvailable } from "@/lib/native/flood-watch";
import { enableMissionNotices, linkMissionNotices, type MissionNoticeState } from "@/lib/utilities/mission-notices";
import { cn } from "@/lib/utils";

const TEXT: Record<MissionNoticeState, string> = {
  on: "This device tells you about new and cancelled missions, also when it is locked.",
  off: "Get a notice on this device when your team gets a mission or one is cancelled, also when it is locked.",
  blocked: "Notifications or location are off for this app. Allow them in the device's settings to hear about new missions.",
  unavailable: "Keep this page open to hear about new missions, or install the latest app.",
};

/** Whether this device tells the crew about new missions when the portal is closed. */
export function MissionNotices({ className }: { className?: string }) {
  const [state, setState] = useState<MissionNoticeState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void linkMissionNotices().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setState(await enableMissionNotices());
    setBusy(false);
  }

  if (!state) return null;
  return (
    <div
      role="status"
      data-testid="mission-notices"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs",
        state === "on" ? "bg-safe-soft text-safe-ink" : "bg-watch-soft text-watch-ink",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        {state === "on" ? <BellRing className="size-4 shrink-0" aria-hidden /> : <BellOff className="size-4 shrink-0" aria-hidden />}
        {TEXT[state]}
        {state === "on" && floodWatchAvailable() && " Leave the app in the background: swiping it away stops the notices."}
      </span>
      {state === "off" && (
        <Button size="sm" onClick={turnOn} disabled={busy}>
          Turn on
        </Button>
      )}
    </div>
  );
}
