"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n/i18n-provider";
import { markSosUpdateSeen, readMySos, syncAccountSos } from "@/lib/utilities/my-sos";
import type { SosStep } from "@/lib/utilities/sos-updates";

const POLL_MS = 10_000;
const DAY_MS = 86_400_000;

/**
 * On every citizen page: announces news about this device's open SOS (team
 * assigned, on the way, almost there, cannot come, …). The SOS page announces
 * its own news, so there it only remembers what was already seen.
 */
export function SosUpdateToasts() {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const latest = useRef({ t, router, pathname });
  useEffect(() => {
    latest.current = { t, router, pathname };
  });

  useEffect(() => {
    const closed = new Set<string>();
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        for (const sos of readMySos()) {
          if (closed.has(sos.ref) || Date.now() - Date.parse(sos.createdAt) > DAY_MS) continue;
          const res = await fetch("/api/sos/updates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ref: sos.ref, token: sos.token }),
          });
          if (res.status === 404) closed.add(sos.ref);
          if (!res.ok) continue;
          const update = (await res.json()) as { key: string; step: SosStep; team: string | null; closed: boolean };
          if (update.closed) closed.add(sos.ref);
          const isNews = markSosUpdateSeen(sos.ref, update.key);
          const page = latest.current;
          const url = `/citizen/sos/${sos.ref}`;
          if (!isNews || update.step === "received" || update.step === "cancelled" || page.pathname === url) continue;
          const show = update.step === "reassigning" ? toast.warning : toast.success;
          show(page.t(`sos.update.${update.step}`, { team: update.team ?? "" }), {
            duration: 15_000,
            action: { label: page.t("sos.update.open"), onClick: () => page.router.push(url) },
          });
          navigator.vibrate?.(120);
        }
      } catch {
        // Offline: the next check tells.
      } finally {
        busy = false;
      }
    };
    // The account's SOS may have been sent from another device.
    void syncAccountSos().then(check);
    const timer = setInterval(() => void check(), POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return null;
}
