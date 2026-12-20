"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertAlarm } from "@/components/alerts/alert-alarm";
import { useRealtimeRows } from "@/lib/supabase/use-realtime-rows";
import { fetchWithTimeout } from "@/lib/utilities/fetch-timeout";
import { onPushedAlert } from "@/lib/utilities/push-alerts";
import type { DataMode } from "@/lib/hydromet/live";
import type { Alert } from "@/types/domain";

const NO_ALERTS: Alert[] = [];

/**
 * The flood-alert alarm on pages outside the citizen app: the landing page,
 * sign-in (people wait there for their SMS code), the offline page and the
 * rescue team console. Citizen pages ring through their own data provider,
 * and the control centre publishes the alerts itself, so both are skipped.
 */
export function GlobalAlertAlarm() {
  const pathname = usePathname() ?? "";
  const covered = pathname.startsWith("/citizen") || pathname.startsWith("/dashboard");
  return covered ? null : <PublicAlertAlarm />;
}

type Snapshot = { alerts: Alert[]; dataMode: DataMode };

function PublicAlertAlarm() {
  const [snap, setSnap] = useState<Snapshot | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithTimeout("/api/public/snapshot", { cache: "no-store" }, 15_000);
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; alerts?: Alert[]; dataMode?: DataMode };
      // A failed server read would look like "no alerts": keep what we had.
      if (!data.ok) return;
      setSnap({ alerts: data.alerts ?? [], dataMode: data.dataMode === "simulation" ? "simulation" : "live" });
    } catch {
      // Offline: try again when the connection or the page comes back.
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch resolves
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", load);
    const offPush = onPushedAlert(() => void load());
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", load);
      offPush();
    };
  }, [load]);

  const dataMode = snap?.dataMode ?? "live";
  const { rows } = useRealtimeRows("alerts", snap?.alerts ?? NO_ALERTS, {
    enabled: snap !== null,
    keep: (a) =>
      a.is_active && (!a.expires_at || new Date(a.expires_at) > new Date()) && (dataMode === "simulation" || a.source_type !== "simulated"),
    dropOnHidden: true,
    // (Re)joined after a disconnect or a locked phone: fetch anything missed.
    onSubscribed: () => void load(),
  });

  const alerts = useMemo(() => [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), [rows]);
  return <AlertAlarm alerts={alerts} ready={snap !== null} />;
}
