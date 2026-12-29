"use client";

import { useEffect, useTransition } from "react";
import { Bot } from "lucide-react";
import { toast } from "sonner";
import { setAutoDispatch } from "@/app/dashboard/actions";
import { Switch } from "@/components/ui/switch";
import { waitingForTeam } from "@/lib/utilities/ops-metrics";
import { cn } from "@/lib/utils";
import { useOpsData } from "./ops-data";

const CHECK_MS = 30_000;

/** On/off switch for automatic dispatch, and what it could not solve by itself. */
export function AutoDispatchCard() {
  const { autoDispatch, sos, now } = useOpsData();
  const [pending, startTransition] = useTransition();
  const on = autoDispatch === true;

  // An open dashboard also keeps the check for unanswered missions going.
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => void fetch("/api/dispatch/run", { method: "POST" }).catch(() => undefined), CHECK_MS);
    return () => clearInterval(t);
  }, [on]);

  // Not set up in this database yet (migration 0016).
  if (autoDispatch === null) return null;
  const stuck = on ? waitingForTeam(sos, now).length : 0;

  return (
    <div className={cn("flex items-center gap-3 rounded-xl border bg-card p-3 shadow-xs", stuck > 0 && "border-danger/40")} data-testid="auto-dispatch">
      <Bot className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold" id="auto-dispatch-label">Automatic dispatch {on ? "is on" : "is off"}</p>
        <p className="text-xs text-muted-foreground">
          {on
            ? "Each new SOS gets the nearest available team. If it does not accept in 5 minutes, the next team is sent. Teams you assign yourself are not changed."
            : "You must assign a team to every SOS yourself."}
        </p>
        {stuck > 0 && (
          <p role="alert" className="mt-1 text-xs font-semibold text-danger-ink">
            {stuck} SOS {stuck === 1 ? "has" : "have"} no team and {stuck === 1 ? "needs" : "need"} you. Every team is busy, out of reach, or has no rescuer linked in Users &amp; roles.
          </p>
        )}
      </div>
      <Switch
        checked={on}
        disabled={pending}
        aria-labelledby="auto-dispatch-label"
        onCheckedChange={(next) =>
          startTransition(async () => {
            const res = await setAutoDispatch(next);
            if (res.ok) toast.success(res.message);
            else toast.error(res.error);
          })
        }
      />
    </div>
  );
}
