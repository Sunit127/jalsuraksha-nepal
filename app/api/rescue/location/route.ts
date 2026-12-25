import { createClient } from "@supabase/supabase-js";
import { after, NextResponse, type NextRequest } from "next/server";
import { canAccess } from "@/lib/auth/roles";
import { sendNearbyUpdate } from "@/lib/services/sos-updates";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { teamLocationSchema } from "@/lib/validation/schemas";
import type { Database } from "@/types/database.types";

/**
 * The team's live GPS position while on a mission. Only the team's own members
 * can write it (RLS), and it is visible only to staff, the team and the citizen
 * whose SOS the team is assigned to.
 *
 * Browsers are signed in by cookie. The apps send the session's access token
 * instead, because with the phone locked the request comes from native code.
 */
export async function POST(request: NextRequest) {
  const parsed = teamLocationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid position." }, { status: 400 });
  const v = parsed.data;

  try {
    const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const supabase = bearer
      ? createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${bearer}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : await createSupabaseServerClient();
    const { data: auth } = await supabase.auth.getUser(bearer);
    if (!auth.user || auth.user.is_anonymous) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const { data: profile } = await supabase.from("profiles").select("role, rescue_team_id").eq("id", auth.user.id).maybeSingle();
    const teamId = profile?.rescue_team_id;
    if (!profile || !canAccess(profile.role, "rescue") || !teamId) {
      return NextResponse.json({ error: "Your account is not linked to a rescue team." }, { status: 403 });
    }

    const { data: before } = await supabase
      .from("team_locations")
      .select("latitude, longitude, updated_at")
      .eq("team_id", teamId)
      .maybeSingle();
    const { error } = await supabase.from("team_locations").upsert({
      team_id: teamId,
      latitude: v.latitude,
      longitude: v.longitude,
      accuracy_m: v.accuracyM == null ? null : Math.round(Math.min(v.accuracyM, 100_000)),
      heading_deg: v.headingDeg == null ? null : Math.round(Math.min(Math.max(v.headingDeg, 0), 359)),
      speed_mps: v.speedMps == null ? null : Math.min(Math.max(v.speedMps, 0), 9999),
      updated_by: auth.user.id,
    });
    if (error) {
      console.error("[api/rescue/location] failed", error.message);
      return NextResponse.json({ error: "Could not share the team position." }, { status: 500 });
    }
    after(() =>
      sendNearbyUpdate(
        teamId,
        before && { position: { lat: before.latitude, lng: before.longitude }, updatedAt: before.updated_at },
        { lat: v.latitude, lng: v.longitude },
      ),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/rescue/location] failed", error);
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }
}
