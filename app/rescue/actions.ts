"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { authorize } from "@/lib/auth/session";
import { autoDispatch } from "@/lib/services/dispatch";
import { createMissionKey } from "@/lib/services/mission-key";
import { sendSosUpdate } from "@/lib/services/sos-updates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { friendlyWorkflowError } from "@/lib/utilities/errors";
import { assignmentStatusSchema, firstIssue } from "@/lib/validation/schemas";
import type { AssignmentStatus } from "@/types/domain";

export type RescueResult = { ok: true } | { ok: false; error: string };

export async function updateMissionStatus(input: {
  assignmentId: string;
  status: AssignmentStatus;
  note?: string;
}): Promise<RescueResult> {
  const parsed = assignmentStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const auth = await authorize("rescue");
  if (!auth.ok) return { ok: false, error: "You do not have permission to do that." };

  const supabase = await createSupabaseServerClient();
  // The database function re-checks team membership and the transition.
  const { data: assignment, error } = await supabase.rpc("update_assignment_status", {
    p_assignment_id: parsed.data.assignmentId,
    p_status: parsed.data.status,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message) };
  if (assignment) after(() => sendSosUpdate(assignment.sos_id).then(autoDispatch));
  revalidatePath("/rescue");
  return { ok: true };
}

/** For the iPhone app, which asks for new missions itself (see lib/services/mission-key.ts). */
export async function missionNoticeKey(): Promise<string | null> {
  const auth = await authorize("rescue");
  if (!auth.ok || !auth.session.userId || !auth.session.profile?.rescue_team_id) return null;
  return createMissionKey(auth.session.userId);
}

export async function setAvailability(available: boolean): Promise<RescueResult> {
  const auth = await authorize("rescue");
  if (!auth.ok) return { ok: false, error: "You do not have permission to do that." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_own_team_availability", { p_available: Boolean(available) });
  if (error) return { ok: false, error: friendlyWorkflowError(error.message) };
  if (available) after(autoDispatch);
  revalidatePath("/rescue");
  return { ok: true };
}
