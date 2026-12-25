"use client";

import { useCallback, useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { enableSosNotices, linkSosNotices, type SosNoticeState } from "@/lib/utilities/sos-notices";
import { cn } from "@/lib/utils";

/** Whether this phone tells the sender about the rescue when the page is closed. */
export function SosNotices({ reference, token, hasOwner }: { reference: string; token: string; hasOwner: boolean }) {
  const { t } = useI18n();
  const [state, setState] = useState<SosNoticeState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void linkSosNotices(reference, token, hasOwner).then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [reference, token, hasOwner]);

  const turnOn = useCallback(async () => {
    setBusy(true);
    setState(await enableSosNotices(reference, token, hasOwner));
    setBusy(false);
  }, [reference, token, hasOwner]);

  if (!state) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs",
        state === "on" ? "bg-safe-soft text-safe-ink" : "bg-watch-soft text-watch-ink",
      )}
      role="status"
      data-testid="sos-notices"
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        {state === "on" ? <BellRing className="size-4 shrink-0" aria-hidden /> : <BellOff className="size-4 shrink-0" aria-hidden />}
        {t(`sos.notices.${state}`)}
      </span>
      {state === "off" && (
        <Button size="sm" onClick={turnOn} disabled={busy}>
          {t("sos.notices.turnOn")}
        </Button>
      )}
    </div>
  );
}
