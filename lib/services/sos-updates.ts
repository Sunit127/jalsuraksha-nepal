import "server-only";

import { pushToUser } from "@/lib/services/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { haversineMeters } from "@/lib/utilities/geo";
import { becameNearby, sosStep, sosUpdateKey, sosUpdateText, type SosState } from "@/lib/utilities/sos-updates";
import type { LatLng } from "@/types/domain";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type SosRow = { id: string; status: SosState["status"]; latitude: number; longitude: number };

const PUSH_TTL_S = 3600;

async function readState(admin: Admin, sos: SosRow): Promise<SosState> {
  const { data: assignment, error } = await admin
    .from("rescue_assignments")
    .select("status, assigned_at, en_route_at, rescue_team_id, rescue_teams(call_sign)")
    .eq("sos_id", sos.id)
    .order("assigned_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  let position: SosState["position"] = null;
  if (assignment && sos.status === "en_route") {
    const { data: at } = await admin
      .from("team_locations")
      .select("latitude, longitude, updated_at")
      .eq("team_id", assignment.rescue_team_id)
      .maybeSingle();
    if (at) {
      const distanceM = haversineMeters({ lat: at.latitude, lng: at.longitude }, { lat: sos.latitude, lng: sos.longitude });
      position = { distanceM, updatedAt: at.updated_at };
    }
  }
  return { status: sos.status, assignment, team: assignment?.rescue_teams?.call_sign ?? null, position };
}

/** The current update for the holder of the tracking code; null when there is no such SOS. */
export async function sosUpdateForToken(ref: string, token: string) {
  const admin = createSupabaseAdminClient();
  const { data: sos, error } = await admin
    .from("sos_requests")
    .select("id, status, latitude, longitude")
    .eq("reference_code", ref)
    .eq("tracking_token", token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!sos) return null;
  const state = await readState(admin, sos);
  const step = sosStep(state);
  const text = sosUpdateText(step, state.team);
  return {
    key: sosUpdateKey(state),
    step,
    team: state.team,
    title: text?.title ?? null,
    body: text?.body ?? null,
    closed: step === "resolved" || step === "cancelled",
  };
}

/**
 * Tells the sender's devices what just changed. Run it after the response
 * (`after`): it never throws, and a failed push must not undo the change.
 */
export async function sendSosUpdate(sosId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: sos } = await admin
      .from("sos_requests")
      .select("id, status, latitude, longitude, user_id, reference_code")
      .eq("id", sosId)
      .maybeSingle();
    if (!sos?.user_id) return;
    const state = await readState(admin, sos);
    const text = sosUpdateText(sosStep(state), state.team);
    if (!text) return;
    await pushToUser(
      sos.user_id,
      {
        ...text,
        kind: "sos",
        // One notification per SOS: the newest update replaces the last.
        tag: `sos:${sos.reference_code}`,
        // No tracking code here: the device that sent it, or the account, has it.
        url: `/citizen/sos/${sos.reference_code}`,
        urgent: false,
        alertId: "",
      },
      PUSH_TTL_S,
    );
  } catch (error) {
    console.error("[sos] update push failed", error);
  }
}

/** "Almost there", once per trip, when the team's new position comes within reach. */
export async function sendNearbyUpdate(teamId: string, before: { position: LatLng; updatedAt: string } | null, after: LatLng): Promise<void> {
  try {
    const { data: trips } = await createSupabaseAdminClient()
      .from("rescue_assignments")
      .select("en_route_at, sos_id, sos_requests(latitude, longitude)")
      .eq("rescue_team_id", teamId)
      .eq("status", "en_route");
    for (const trip of trips ?? []) {
      if (!trip.sos_requests) continue;
      const at = { lat: trip.sos_requests.latitude, lng: trip.sos_requests.longitude };
      if (becameNearby(before, after, at, trip.en_route_at)) await sendSosUpdate(trip.sos_id);
    }
  } catch (error) {
    console.error("[sos] nearby push failed", error);
  }
}
