"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronDown, MapPin, Navigation, Phone, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { LiveMap } from "@/components/map";
import { PriorityBadge, SosStatusBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { SITUATION_LABEL } from "@/lib/risk-engine/sos-priority";
import { formatPhone, timeAgo } from "@/lib/utilities/format";
import { formatDistance } from "@/lib/utilities/geo";
import { sortRescueQueue } from "@/lib/utilities/rescue-queue";
import { cn } from "@/lib/utils";
import type { Hospital, RescueTeam } from "@/types/domain";
import type { Database } from "@/types/database.types";

export type OpenSos = Database["public"]["Functions"]["open_sos_for_rescue"]["Returns"][number] & { photoUrl: string | null };

const REFRESH_MS = 15_000;

/**
 * Every open SOS, for rescue crews: map, list, people, contact and directions.
 * Operators still decide which team goes. The data comes from a database
 * function (not table access), so it refreshes on a timer, not via Realtime.
 */
export function OpenSosBoard({
  sos,
  teams,
  team,
  hospitals,
}: {
  /** null = the list could not be loaded. */
  sos: OpenSos[] | null;
  teams: Pick<RescueTeam, "id" | "call_sign">[];
  team: RescueTeam;
  hospitals: Hospital[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  useEffect(() => {
    if (!sos) return;
    const fresh = known.current ? sos.filter((s) => !known.current!.has(s.id)) : [];
    known.current = new Set([...(known.current ?? []), ...sos.map((s) => s.id)]);
    if (!fresh.length) return;
    toast.warning(fresh.length === 1 ? `New SOS — ${fresh[0].reference_code}` : `${fresh.length} new SOS requests`, {
      description: fresh.length === 1 ? (fresh[0].location_name ?? "GPS location") : undefined,
    });
    if ("vibrate" in navigator) navigator.vibrate?.(200);
  }, [sos]);

  const base = useMemo(() => ({ lat: team.latitude, lng: team.longitude }), [team.latitude, team.longitude]);
  const queue = useMemo(() => sortRescueQueue(sos ?? [], base), [sos, base]);
  const callSign = useMemo(() => new Map(teams.map((t) => [t.id, t.call_sign])), [teams]);
  const focused = queue.find((s) => s.id === selected);

  function select(id: string) {
    setSelected((current) => (current === id ? null : id));
  }

  return (
    <section aria-labelledby="open-sos-title" className="grid gap-3 rounded-2xl border bg-card p-4" data-testid="open-sos">
      <div>
        <h2 id="open-sos-title" className="text-lg font-bold">
          All open SOS{sos && ` (${sos.length})`}
        </h2>
        <p className="text-sm text-muted-foreground">
          Everyone who needs help now, most urgent first. The Operations Centre assigns the teams.
        </p>
      </div>

      {!sos ? (
        <p role="alert" className="rounded-xl bg-high-soft p-3 text-sm text-high-ink">
          The full SOS list could not be loaded. Your own missions still work. Contact the Operations Centre for other requests.
        </p>
      ) : queue.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          <ShieldCheck className="size-5 text-safe" aria-hidden /> No open SOS requests right now.
        </p>
      ) : (
        <>
          <LiveMap
            className="h-[320px]"
            center={focused ? { lat: focused.latitude, lng: focused.longitude } : base}
            zoom={13}
            sos={queue}
            teams={[team]}
            hospitals={hospitals}
            selectedSosId={selected}
            onSosSelect={(s) => setSelected(s.id)}
            fitBounds={
              focused
                ? { key: `sos:${focused.id}`, points: [base, { lat: focused.latitude, lng: focused.longitude }] }
                : { key: "all", points: [base, ...queue.map((s) => ({ lat: s.latitude, lng: s.longitude }))] }
            }
          />
          <ul className="grid gap-2">
            {queue.map((s) => {
              const open = s.id === selected;
              const assigned = s.assigned_team_id ? callSign.get(s.assigned_team_id) : null;
              return (
                <li key={s.id} className={cn("rounded-xl border", open && "border-primary")}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => select(s.id)}
                    className="flex w-full cursor-pointer items-start gap-2 p-3 text-left"
                  >
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-bold tabular">{s.reference_code}</span>
                        {s.effective_priority && <PriorityBadge level={s.effective_priority} />}
                        <SosStatusBadge status={s.status} />
                      </span>
                      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{s.location_name ?? "GPS location"}</span>
                        <span className="flex items-center gap-1"><Users className="size-3.5" aria-hidden />{s.people_count}</span>
                        {s.distanceM !== null && <span>{formatDistance(s.distanceM)} from base</span>}
                        <span>{timeAgo(s.created_at)}</span>
                      </span>
                      <span className="text-xs font-medium">
                        {s.assigned_team_id === team.id
                          ? "Assigned to your team"
                          : s.assigned_team_id
                            ? `Team ${assigned ?? "assigned"}`
                            : "No team assigned yet"}
                      </span>
                    </span>
                    <ChevronDown className={cn("mt-1 size-4 shrink-0 transition", open && "rotate-180")} aria-hidden />
                  </button>
                  {open && (
                    <div className="grid gap-3 border-t p-3 text-sm">
                      <p>
                        <span className="font-semibold">{SITUATION_LABEL[s.situation]}</span>
                        {s.description && ` — ${s.description}`}
                      </p>
                      <p className="text-muted-foreground">
                        {s.people_count} people · {s.children_count} children · {s.elderly_count} elderly ·{" "}
                        <span className={cn(s.injured && "font-semibold text-danger-ink")}>{s.injured ? "Injured" : "No injuries reported"}</span>
                      </p>
                      <p className="text-xs text-muted-foreground tabular">
                        {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                        {s.location_accuracy_m !== null && ` (±${s.location_accuracy_m} m)`}
                        {s.location_updated_at && ` · position updated ${timeAgo(s.location_updated_at)}`}
                      </p>
                      {s.photoUrl && (
                        <Image
                          src={s.photoUrl}
                          alt={`Photo sent with ${s.reference_code}`}
                          width={640}
                          height={480}
                          unoptimized
                          className="max-h-72 w-full rounded-lg object-contain"
                        />
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <Button asChild>
                          <a href={`tel:${s.phone}`}><Phone /> {formatPhone(s.phone)}</a>
                        </Button>
                        <Button asChild variant="outline">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude}%2C${s.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Navigation /> Navigate
                          </a>
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
