"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Clock3,
  Info,
  LifeBuoy,
  Loader2,
  Phone,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PriorityBadge, SosStatusBadge } from "@/components/shared/status-badges";
import { RescueTeamMap, type SafeHospital, type SafeShelter, type TeamLocation } from "@/components/sos/rescue-team-map";
import { LiveLocationShare } from "@/components/sos/live-location-share";
import { SafePlaces } from "@/components/sos/safe-places";
import { SosNotices } from "@/components/sos/sos-notices";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useI18n } from "@/components/i18n/i18n-provider";
import { EMERGENCY_CONTACTS } from "@/lib/demo/scenario";
import type { TFunction } from "@/lib/i18n/translate";
import { SITUATION_LABEL, type PriorityFactor } from "@/lib/risk-engine/sos-priority";
import { getSupabaseBrowserClient, prepareRealtime } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { formatClock } from "@/lib/utilities/format";
import { sharesLiveLocation, syncAccountSos, tokenForRef } from "@/lib/utilities/my-sos";
import { sosStep, sosUpdateKey } from "@/lib/utilities/sos-updates";
import { CITIZEN_TIMELINE, isSosOpen, timelineTimes } from "@/lib/utilities/status";
import { cn } from "@/lib/utils";
import type { AssignmentStatus, PriorityLevel, SosSituation, SosStatus } from "@/types/domain";

type TrackResponse = {
  sos: {
    id: string;
    reference_code: string;
    status: SosStatus;
    priority_score: number;
    priority_level: PriorityLevel;
    priority_factors: PriorityFactor[];
    operator_priority_override: PriorityLevel | null;
    effective_priority: PriorityLevel;
    people_count: number;
    children_count: number;
    elderly_count: number;
    injured: boolean;
    situation: SosSituation;
    location_name: string | null;
    latitude: number;
    longitude: number;
    created_at: string;
    has_owner: boolean;
  };
  history: { to_status: SosStatus; note: string | null; created_at: string }[];
  assignment: {
    status: AssignmentStatus;
    assigned_at: string;
    en_route_at: string | null;
    arrived_at: string | null;
    rescue_teams: { call_sign: string; name: string; personnel_count: number; equipment: string[]; contact_phone: string | null } | null;
  } | null;
  /** Assigned team's live GPS position (only during an active mission). */
  teamLocation: TeamLocation | null;
  safePlaces: { shelters: SafeShelter[]; hospitals: SafeHospital[] };
  fetchedAt: string;
};

const POLL_MS = 6000;

const SITUATION_BY_LABEL = Object.fromEntries(Object.entries(SITUATION_LABEL).map(([k, v]) => [v, k]));

/**
 * Priority factors are stored with English labels; show them in the reader's
 * language when they match a known pattern (otherwise as stored).
 */
export function priorityFactorLabel(label: string, t: TFunction): string {
  const situation = SITUATION_BY_LABEL[label];
  if (situation) return t(`sos.situation.${situation as SosSituation}`);
  if (label === "Injury reported") return t("sos.tracker.factor.injury");
  let m = /^(\d+) child(?:ren)?$/.exec(label);
  if (m) return t("sos.tracker.factor.children", { count: Number(m[1]) });
  m = /^(\d+) elderly (?:person|people)$/.exec(label);
  if (m) return t("sos.tracker.factor.elderly", { count: Number(m[1]) });
  m = /^(\d+) people in group$/.exec(label);
  if (m) return t("sos.tracker.factor.people", { count: Number(m[1]) });
  m = /^Inside (SAFE|WATCH|HIGH|DANGER) flood-risk zone$/.exec(label);
  if (m) return t("sos.tracker.factor.zone", { level: t(`common.risk.${m[1].toLowerCase() as "safe" | "watch" | "high" | "danger"}`) });
  return label;
}

export function SosTracker({ reference, tokenFromUrl }: { reference: string; tokenFromUrl: string | null }) {
  const [token, setToken] = useState<string | null>(tokenFromUrl);
  const [data, setData] = useState<TrackResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const lastUpdate = useRef<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [shareLive, setShareLive] = useState(false);
  // Looking up the signed-in account's own SOS when this device has no code.
  const [lookingUp, setLookingUp] = useState(!tokenFromUrl);
  const { t, timeAgo, num } = useI18n();
  // Read inside polling callbacks, so a language switch applies at once.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage after mount
    setShareLive(sharesLiveLocation(reference));
    if (tokenFromUrl) return;
    const local = tokenForRef(reference);
    if (local) {
      setToken(local);
      setLookingUp(false);
      return;
    }
    let alive = true;
    void syncAccountSos().then(() => {
      if (!alive) return;
      setToken(tokenForRef(reference));
      setLookingUp(false);
    });
    return () => {
      alive = false;
    };
  }, [reference, tokenFromUrl]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/sos/track?ref=${encodeURIComponent(reference)}&token=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError(res.status === 404 ? tRef.current("sos.tracker.notFound") : tRef.current("sos.tracker.unavailable"));
        return;
      }
      const json = (await res.json()) as TrackResponse;
      setError(null);
      setData(json);
      const state = {
        status: json.sos.status,
        assignment: json.assignment,
        team: json.assignment?.rescue_teams?.call_sign ?? null,
        position: json.teamLocation,
      };
      const key = sosUpdateKey(state);
      const step = sosStep(state);
      if (lastUpdate.current && lastUpdate.current !== key && step !== "received" && step !== "cancelled") {
        const msg = tRef.current(`sos.update.${step}`, { team: state.team ?? "" });
        if (step === "reassigning") toast.warning(msg, { duration: 15_000 });
        else toast.success(msg);
        setAnnounce(msg);
        if ("vibrate" in navigator) navigator.vibrate?.(120);
      }
      lastUpdate.current = key;
    } catch {
      setError(tRef.current("sos.tracker.connectionLost"));
    }
  }, [reference, token]);

  // Initial load + polling fallback.
  useEffect(() => {
    if (!token) return;
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [token, load]);

  // Realtime: instant updates when this device's session owns the SOS.
  const sosId = data?.sos.id;
  useEffect(() => {
    if (!sosId || !isSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    const refresh = () => void load();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void prepareRealtime().then(async () => {
      // Without a session RLS hides this SOS from Realtime; rely on polling
      // and don't claim to be "live".
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;
      channel = supabase
      .channel(`sos-track:${sosId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sos_requests", filter: `id=eq.${sosId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "rescue_assignments", filter: `sos_id=eq.${sosId}` }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "incident_status_history", filter: `sos_id=eq.${sosId}` }, refresh)
      // RLS only delivers the position of the team assigned to this SOS.
      .on("postgres_changes", { event: "*", schema: "public", table: "team_locations" }, refresh)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    });
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [sosId, load]);

  async function markSafe() {
    if (!token) return;
    setCancelling(true);
    try {
      const res = await fetch("/api/sos/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: reference, token }),
      });
      if (!res.ok) throw new Error();
      toast.success(t("sos.tracker.markedSafe"));
      await load();
    } catch {
      toast.error(t("sos.tracker.markSafeFailed"));
    } finally {
      setCancelling(false);
    }
  }

  if (!token && lookingUp) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" /> {t("sos.tracker.loading")}
      </div>
    );
  }

  if (!token) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("sos.tracker.linkIncompleteTitle")}</AlertTitle>
        <AlertDescription>{t("sos.tracker.linkIncomplete", { ref: reference })}</AlertDescription>
      </Alert>
    );
  }

  if (!data) {
    return error ? (
      <Alert variant="destructive">
        <AlertTitle>{reference}</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" /> {t("sos.tracker.loading")}
      </div>
    );
  }

  const { sos, assignment, history } = data;
  const times = timelineTimes(history);
  const closed = !isSosOpen(sos.status);
  const cancelled = sos.status === "cancelled";
  const team = assignment?.status !== "cancelled" ? assignment?.rescue_teams : null;
  const cancelledTeam = assignment?.status === "cancelled" ? assignment.rescue_teams : null;

  return (
    <div className="grid gap-4">
      <p aria-live="polite" className="sr-only">{announce}</p>

      <section
        className={cn(
          "rounded-2xl p-5 text-white shadow-md",
          sos.status === "resolved" ? "bg-safe-strong" : cancelled ? "bg-slate-600" : "bg-danger",
        )}
      >
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-full bg-white/20">
            {sos.status === "resolved" || cancelled ? <ShieldCheck className="size-7" aria-hidden /> : <CheckCircle2 className="size-7" aria-hidden />}
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {sos.status === "resolved" ? t("sos.tracker.completed") : cancelled ? t("sos.tracker.closed") : t("sos.tracker.sent")}
            </h1>
            <p className="text-sm text-white">
              {cancelled
                ? t("sos.tracker.reportedSafe")
                : t("sos.tracker.sentAt", { ago: timeAgo(sos.created_at), time: `${num(formatClock(sos.created_at))} ${t("common.npt")}` })}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-black/15 p-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-white">{t("sos.tracker.reference")}</p>
            <p className="whitespace-nowrap text-lg font-bold tabular sm:text-xl" data-testid="sos-reference">{sos.reference_code}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-white">{t("sos.tracker.priority")}</p>
            <p className="text-xl font-bold" data-testid="sos-priority">{t(`common.priority.${sos.effective_priority}`)}</p>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white">
          <span className={cn("size-1.5 rounded-full", live ? "bg-emerald-300" : "bg-white/60")} />
          {live ? t("sos.tracker.liveConnected") : t("sos.tracker.polling", { seconds: POLL_MS / 1000 })}
          {error && ` · ${error}`}
        </p>
      </section>

      {shareLive && !closed && <LiveLocationShare reference={reference} token={token} />}
      {!closed && <SosNotices reference={reference} token={token} hasOwner={sos.has_owner} />}

      {!team && !closed && (
        <section className="flex gap-3 rounded-2xl border-2 border-watch bg-watch-soft p-4 text-watch-ink" data-testid="no-team-card">
          <Clock3 className="mt-0.5 size-6 shrink-0" aria-hidden />
          <div>
            <p className="text-lg font-bold">
              {cancelledTeam ? t("sos.tracker.teamCannotCome", { team: cancelledTeam.call_sign }) : t("sos.tracker.noTeamYet")}
            </p>
            <p className="mt-1 text-sm">{t("sos.tracker.choosingTeam")}</p>
          </div>
        </section>
      )}

      {team && !closed && (
        <section className="rounded-2xl border-2 border-info bg-info-soft p-4 text-info-ink" data-testid="team-card">
          <p className="label-caps">{t("sos.tracker.teamAssigned")}</p>
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xl font-bold">
              <Truck className="size-6" aria-hidden /> {t("sos.tracker.team", { team: team.call_sign })}
            </p>
            <span className="rounded-lg bg-info px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white">
              {t(`sos.assignment.${assignment!.status}`)}
            </span>
          </div>
          <p className="mt-1 text-sm">
            {t("sos.tracker.teamDetails", { name: team.name, count: team.personnel_count, equipment: team.equipment.join(", ") })}
          </p>
          <p className="mt-2 text-sm font-medium">
            {assignment!.status === "en_route"
              ? t("sos.tracker.teamEnRoute", { team: team.call_sign })
              : assignment!.status === "arrived" || assignment!.status === "in_progress"
                ? t("sos.tracker.teamArrived", { team: team.call_sign })
                : assignment!.status === "accepted"
                  ? t("sos.tracker.teamPreparing")
                  : t("sos.tracker.teamConfirming")}
          </p>
        </section>
      )}

      {team && !closed && (
        <RescueTeamMap
          you={{ lat: sos.latitude, lng: sos.longitude }}
          team={team}
          status={assignment!.status}
          location={data.teamLocation ?? null}
          shelters={data.safePlaces?.shelters ?? []}
          hospitals={data.safePlaces?.hospitals ?? []}
        />
      )}

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-sm font-semibold">{t("sos.tracker.status")}</h2>
        <ol className="mt-3 grid gap-0" aria-label={t("sos.tracker.timeline")}>
          {CITIZEN_TIMELINE.map((step, i) => {
            const reached = Boolean(times[step.key]) || step.reachedBy.includes(sos.status);
            const current =
              reached && !CITIZEN_TIMELINE.slice(i + 1).some((s) => s.reachedBy.includes(sos.status));
            return (
              <li key={step.key} className="relative flex gap-3 pb-4 last:pb-0">
                {i < CITIZEN_TIMELINE.length - 1 && (
                  <span
                    className={cn("absolute top-6 left-[11px] h-[calc(100%-1rem)] w-0.5", reached ? "bg-safe" : "bg-border")}
                    aria-hidden
                  />
                )}
                <span className="relative z-10 mt-0.5">
                  {reached ? (
                    <CheckCircle2 className={cn("size-6 text-safe", current && !closed && "animate-pulse")} aria-hidden />
                  ) : (
                    <Circle className="size-6 text-border" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-semibold", !reached && "text-muted-foreground")}>
                    {t(`sos.tracker.steps.${step.key as "received" | "notified" | "assigned" | "dispatched" | "arrived" | "completed"}`)}
                    {step.key === "assigned" && team && reached && ` — ${t("sos.tracker.team", { team: team.call_sign })}`}
                    <span className="sr-only">{reached ? t("sos.tracker.done") : t("sos.tracker.pending")}</span>
                  </p>
                  {times[step.key] && (
                    <p className="text-xs text-muted-foreground">{num(formatClock(times[step.key]))} {t("common.npt")}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {cancelled && <p className="mt-3 text-sm text-muted-foreground">{t("sos.tracker.closedNote")}</p>}
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("sos.tracker.priorityTitle")}</h2>
          <PriorityBadge level={sos.effective_priority} overridden={Boolean(sos.operator_priority_override)} />
        </div>
        <ul className="mt-2 grid gap-1 text-sm">
          {sos.priority_factors.map((f) => (
            <li key={f.label} className="flex justify-between gap-3">
              <span>{priorityFactorLabel(f.label, t)}</span>
              <span className="font-semibold tabular">+{num(f.points)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 border-t pt-1 font-semibold">
            <span>{t("sos.tracker.score")}</span>
            <span className="tabular">{num(sos.priority_score)}</span>
          </li>
        </ul>
        {sos.operator_priority_override && (
          <p className="mt-2 text-xs text-muted-foreground">{t("sos.tracker.reviewed")}</p>
        )}
        <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t("sos.tracker.disclaimer")}
        </p>
      </section>

      <section className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl border bg-card p-2">
          <Users className="mx-auto size-4 text-muted-foreground" aria-hidden />
          <p className="mt-1 text-lg font-bold tabular">{num(sos.people_count)}</p>
          <p className="text-muted-foreground">{t("sos.tracker.people")}</p>
        </div>
        <div className="rounded-xl border bg-card p-2">
          <p className="text-lg font-bold tabular">{num(`${sos.children_count}/${sos.elderly_count}`)}</p>
          <p className="text-muted-foreground">{t("sos.tracker.childrenElderly")}</p>
        </div>
        <div className="rounded-xl border bg-card p-2">
          <p className="text-sm font-bold">{sos.injured ? t("sos.tracker.injured") : t("sos.tracker.noInjury")}</p>
          <p className="text-muted-foreground">{t(`sos.situation.${sos.situation}`)}</p>
        </div>
      </section>

      {!closed && (
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <LifeBuoy className="size-4" aria-hidden /> {t("sos.tracker.whileWait")}
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/85">
            {(["t1", "t2", "t3", "t4"] as const).map((k) => (
              <li key={k}>{t(`sos.tips.${k}`)}</li>
            ))}
          </ul>
        </section>
      )}

      {!closed && <SafePlaces shelters={data.safePlaces?.shelters ?? []} hospitals={data.safePlaces?.hospitals ?? []} />}

      <div className="grid grid-cols-3 gap-2">
        {EMERGENCY_CONTACTS.map((c) => (
          <Button key={c.number} asChild variant="outline" className="h-auto flex-col py-2">
            <a href={`tel:${c.number}`}>
              <span className="flex items-center gap-1 text-base font-bold"><Phone className="size-4" aria-hidden />{c.number}</span>
              <span className="text-[11px] font-normal text-muted-foreground">{t(`common.contacts.${c.number as "100" | "101" | "102"}`)}</span>
            </a>
          </Button>
        ))}
      </div>

      {!closed && (
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="safe" size="lg" className="w-full">
              <ShieldCheck /> {t("sos.tracker.safe")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("sos.tracker.safeTitle")}</DialogTitle>
              <DialogDescription>{t("sos.tracker.safeBody", { ref: sos.reference_code })}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">{t("sos.tracker.keepOpen")}</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button variant="safe" onClick={markSafe} disabled={cancelling}>
                  {cancelling ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {t("sos.tracker.yesSafe")}
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <SosStatusBadge status={sos.status} />
        <Link href="/citizen/route" className="font-semibold text-primary">{t("sos.tracker.route")}</Link>
      </div>
    </div>
  );
}
