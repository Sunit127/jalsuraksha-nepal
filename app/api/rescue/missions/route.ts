import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { autoDispatchCheck } from "@/lib/services/dispatch";
import { readMissionKey } from "@/lib/services/mission-key";
import { newMissionsFor } from "@/lib/services/missions";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";

const bodySchema = z.object({ key: z.string().max(300) });

/** New missions for the crew member holding the key: asked by the iPhone app in the background. */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`missions:${clientIp(request.headers)}`, 300, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  try {
    const userId = parsed.success ? readMissionKey(parsed.data.key) : null;
    const missions = userId ? await newMissionsFor(userId) : null;
    // The app stops asking on 403 and tells the person.
    if (!missions) return NextResponse.json({ error: "Not a rescue team member." }, { status: 403 });
    after(autoDispatchCheck);
    return NextResponse.json({ missions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/rescue/missions] failed", error);
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }
}
