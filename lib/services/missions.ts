import "server-only";

import { canAccess } from "@/lib/auth/roles";
import { pushToUser } from "@/lib/services/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { missionText } from "@/lib/utilities/mission-text";

const PUSH_TTL_S = 3600;
const COLUMNS = "id, assigned_at, rescue_team_id, sos_requests(reference_code, people_count, location_name, injured)";

/** Missions this person's team has not accepted yet; null when they are not (or no longer) in a rescue team. */
export async function newMissionsFor(userId: string) {
  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, rescue_team_id")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!profile?.rescue_team_id || !canAccess(profile.role, "rescue")) return null;
  const { data, error } = await admin
    .from("rescue_assignments")
    .select(COLUMNS)
    .eq("rescue_team_id", profile.rescue_team_id)
    .eq("status", "assigned")
    .order("assigned_at", { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message);
  return data.flatMap((m) => (m.sos_requests ? [{ key: `${m.id}:${m.assigned_at}`, ...missionText(m.sos_requests) }] : []));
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
    const { data: crew } = await admin.from("profiles").select("id, role").eq("rescue_team_id", mission.rescue_team_id);
    const content = {
      ...missionText(mission.sos_requests),
      kind: "mission" as const,
      // Same tag as the open portal's own notification, so the two replace each other.
      tag: `mission:${mission.id}`,
      url: "/rescue",
      urgent: false,
      alertId: "",
    };
    const members = (crew ?? []).filter((p) => canAccess(p.role, "rescue"));
    const results = await Promise.allSettled(members.map((p) => pushToUser(p.id, content, PUSH_TTL_S)));
    for (const r of results) if (r.status === "rejected") console.error("[missions] push failed", r.reason);
  } catch (error) {
    console.error("[missions] push failed", error);
  }
}
