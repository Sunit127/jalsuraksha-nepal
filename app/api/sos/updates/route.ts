import { after, NextResponse, type NextRequest } from "next/server";
import { autoDispatchCheck } from "@/lib/services/dispatch";
import { sosUpdateForToken } from "@/lib/services/sos-updates";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";
import { sosTrackQuerySchema } from "@/lib/validation/schemas";

/**
 * The latest rescue update for an SOS, small enough to ask every 10 seconds:
 * used on every citizen page and by the iPhone app in the background. POST
 * keeps the tracking code out of URLs and logs.
 */
export async function POST(request: NextRequest) {
  // Generous: mobile carriers put many phones behind one address.
  const limit = await rateLimit(`sos-updates:${clientIp(request.headers)}`, 300, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  const parsed = sosTrackQuerySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "SOS not found." }, { status: 404 });
  try {
    const update = await sosUpdateForToken(parsed.data.ref, parsed.data.token);
    if (!update) return NextResponse.json({ error: "SOS not found." }, { status: 404 });
    if (!update.closed) after(autoDispatchCheck);
    return NextResponse.json(update, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/sos/updates] failed", error);
    return NextResponse.json({ error: "Status temporarily unavailable." }, { status: 503 });
  }
}
