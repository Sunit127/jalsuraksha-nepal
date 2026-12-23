import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";
import { sosLocationUpdateSchema } from "@/lib/validation/schemas";

/**
 * Live caller position while an SOS is open (proven by its tracking token).
 * `recordedAt` is set when the phone recorded the fix while offline.
 * The control centre's map follows it through Realtime on sos_requests.
 */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`sos-location:${clientIp(request.headers)}`, 30, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const parsed = sosLocationUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid position." }, { status: 400 });
  const v = parsed.data;

  try {
    const admin = createSupabaseAdminClient();
    const accuracy = v.accuracyM === undefined ? (null as unknown as number) : Math.round(Math.min(v.accuracyM, 100_000));
    const base = { p_reference: v.ref, p_token: v.token, p_latitude: v.latitude, p_longitude: v.longitude, p_accuracy_m: accuracy };
    // Fixes recorded while offline keep their real time (migration 0014);
    // until that migration is applied, fall back to "received now".
    let { data, error } = await admin.rpc("update_sos_location_recorded", {
      ...base,
      p_recorded_at: v.recordedAt ?? new Date().toISOString(),
    });
    if (error && /update_sos_location_recorded|PGRST202|function/i.test(`${error.code ?? ""} ${error.message}`) && !error.message.startsWith("NOT_FOUND")) {
      ({ data, error } = await admin.rpc("update_sos_location_with_token", base));
    }
    if (error) {
      const notFound = error.message.startsWith("NOT_FOUND");
      if (!notFound) console.error("[api/sos/location] failed", error.message);
      return NextResponse.json(
        { error: notFound ? "SOS not found." : "Could not update the location." },
        { status: notFound ? 404 : 500 },
      );
    }
    return NextResponse.json({ status: data?.status, updatedAt: data?.location_updated_at });
  } catch (error) {
    console.error("[api/sos/location] failed", error);
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }
}
