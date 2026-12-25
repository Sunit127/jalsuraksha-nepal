import "server-only";

import { canAccess } from "@/lib/auth/roles";
import { pushToUser } from "@/lib/services/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { missionEndedText, missionText } from "@/lib/utilities/mission-text";

const PUSH_TTL_S = 3600;
const COLUMNS = "id, assigned_at, rescue_team_id, sos_requests(reference_code, people_count, location_name, injured)";
const ENDED_COLUMNS = "id, sos_id, completed_at, rescue_team_id, sos_requests(reference_code)";
/** How long the iPhone app can be out of reach and still hear that a mission ended. */
const ENDED_FEED_MS = 60 * 60_000;

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type EndedRow = { id: string; sos_id: string; completed_at: string | null; sos_requests: { reference_code: string } | null };

/**
 * Notices for missions that others ended. The database writes the history entry
 * in the same transaction as the end of the mission, so both have the same time.
 */
async function endedNotices(admin: Admin, rows: EndedRow[]) {
  if (!rows.length) return [];
  const { data: history, error } = await admin
    .from("incident_status_history")
    .select("sos_id, created_at, actor_role, to_status")
    .in("sos_id", rows.map((r) => r.sos_id));
  if (error) throw new Error(error.message);
  return rows.flatMap((r) => {
    const end = history.find((h) => h.sos_id === r.sos_id && h.created_at === r.completed_at);
    const text = end && r.sos_requests ? missionEndedText(r.sos_requests.reference_code, end) : null;
    return text ? [{ id: r.id, ...text }] : [];
  });
}

/** Missions this person's team has not accepted yet, and those others ended in the last hour; null when they are not (or no longer) in a rescue team. */
export async function newMissionsFor(userId: string) {
  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, rescue_team_id")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!profile?.rescue_team_id || !canAccess(profile.role, "rescue")) return null;
  const [fresh, ended] = await Promise.all([
    admin
      .from("rescue_assignments")
      .select(COLUMNS)
      .eq("rescue_team_id", profile.rescue_team_id)
      .eq("status", "assigned")
      .order("assigned_at", { ascending: false })
      .limit(10),
    admin
      .from("rescue_assignments")
      .select(ENDED_COLUMNS)
      .eq("rescue_team_id", profile.rescue_team_id)
      .in("status", ["cancelled", "completed"])
      .gte("completed_at", new Date(Date.now() - ENDED_FEED_MS).toISOString())
      .order("completed_at", { ascending: false })
      .limit(10),
  ]);
  if (fresh.error) throw new Error(fresh.error.message);
  if (ended.error) throw new Error(ended.error.message);
  return [
    ...(await endedNotices(admin, ended.data)).map(({ id, title, body }) => ({ key: `${id}:ended`, title, body })),
    ...fresh.data.flatMap((m) => (m.sos_requests ? [{ key: `${m.id}:${m.assigned_at}`, ...missionText(m.sos_requests) }] : [])),
  ];
}

async function pushToCrew(admin: Admin, teamId: string, missionId: string, text: { title: string; body: string }) {
  const { data: crew } = await admin.from("profiles").select("id, role").eq("rescue_team_id", teamId);
  const content = {
    ...text,
    kind: "mission" as const,
    // One notification per mission, shared with the open portal's own: the newest replaces the last.
    tag: `mission:${missionId}`,
    url: "/rescue",
    urgent: false,
    alertId: "",
  };
  const members = (crew ?? []).filter((p) => canAccess(p.role, "rescue"));
  const results = await Promise.allSettled(members.map((p) => pushToUser(p.id, content, PUSH_TTL_S)));
  for (const r of results) if (r.status === "rejected") console.error("[missions] push failed", r.reason);
}

/**
 * Tells every member of the team that was just assigned. Run it after the
 * response (`after`): it never throws, a failed push must not undo the assignment.
 */
export async function sendMissionPush(sosId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: mission } = await admin
      .from("rescue_assignments")
      .select(COLUMNS)
      .eq("sos_id", sosId)
      .eq("status", "assigned")
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!mission?.sos_requests) return;
    await pushToCrew(admin, mission.rescue_team_id, mission.id, missionText(mission.sos_requests));
  } catch (error) {
    console.error("[missions] push failed", error);
  }
}

/**
 * Tells the crew to stand down when the change just made to this SOS ended their
 * mission: the person is safe, another team took over, or it was closed. Does
 * nothing when it ended no mission. Never throws, like sendMissionPush.
 */
export async function sendMissionEndedPush(sosId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const [{ data: mission }, { data: latest }] = await Promise.all([
      admin
        .from("rescue_assignments")
        .select(ENDED_COLUMNS)
        .eq("sos_id", sosId)
        .in("status", ["cancelled", "completed"])
        .order("completed_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("incident_status_history")
        .select("created_at")
        .eq("sos_id", sosId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    // An older mission of this SOS, whose crew was told then.
    if (!mission || mission.completed_at !== latest?.created_at) return;
    const [notice] = await endedNotices(admin, [mission]);
    if (notice) await pushToCrew(admin, mission.rescue_team_id, notice.id, { title: notice.title, body: notice.body });
  } catch (error) {
    console.error("[missions] stand-down push failed", error);
  }
}
