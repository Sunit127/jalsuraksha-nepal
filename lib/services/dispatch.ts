import "server-only";

import { sendMissionEndedPush, sendMissionPush } from "@/lib/services/missions";
import { sendSosUpdate } from "@/lib/services/sos-updates";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CHECK_EVERY_MS = 20_000;
let lastCheck = 0;

/**
 * Sends the nearest available team to every waiting SOS and passes on missions
 * nobody accepted (public.auto_dispatch_sos has the rules), then tells the
 * sender and the crews. Run it after the response (`after`), and after any
 * other notice about the same SOS. Never throws.
 */
export async function autoDispatch(): Promise<number> {
  try {
    lastCheck = Date.now();
    const { data, error } = await createSupabaseAdminClient().rpc("auto_dispatch_sos");
    // This database does not have automatic dispatch yet: operators assign teams.
    if (error?.code === "PGRST202") return 0;
    if (error) throw new Error(error.message);
    await Promise.all(
      data.flatMap((d) => [
        sendSosUpdate(d.sos_id),
        sendMissionPush(d.sos_id),
        ...(d.reassigned ? [sendMissionEndedPush(d.sos_id)] : []),
      ]),
    );
    return data.length;
  } catch (error) {
    console.error("[dispatch] automatic dispatch failed", error);
    return 0;
  }
}

/**
 * For requests that phones and dashboards repeat anyway. They are the clock
 * that notices an unanswered mission, so no separate scheduler is needed.
 */
export async function autoDispatchCheck(): Promise<void> {
  if (Date.now() - lastCheck >= CHECK_EVERY_MS) await autoDispatch();
}
