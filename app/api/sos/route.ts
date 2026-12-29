import { after, NextResponse, type NextRequest } from "next/server";
import { getSessionContext } from "@/lib/auth/session";
import { autoDispatch } from "@/lib/services/dispatch";
import { createSosRequest } from "@/lib/services/sos-intake";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";
import { firstIssue, sosFormSchema } from "@/lib/validation/schemas";

/**
 * Guest-capable SOS intake. No account required: if the browser has a
 * (possibly anonymous) Supabase session, the SOS is linked to it so the person
 * receives realtime updates; otherwise the tracking token is the fallback.
 */
export async function POST(request: NextRequest) {
  const session = await getSessionContext();
  // Signed-in (incl. anonymous) devices are limited per device. Guests are
  // limited per IP, generously: mobile carriers in Nepal put many phones
  // behind one IP, and a flood brings many genuine SOS at once. The SOS
  // service also folds repeat requests from the same place into one.
  const limit = session.userId
    ? await rateLimit(`sos:u:${session.userId}`, 6, 10 * 60_000)
    : await rateLimit(`sos:ip:${clientIp(request.headers)}`, 40, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many SOS requests from this device. If you are in danger, call 100 or 102." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterS) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = sosFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 422 });
  }

  try {
    const result = await createSosRequest(parsed.data, { userId: session.userId, source: "app" });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 500 });
    if (!result.duplicate) after(autoDispatch);
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    console.error("[api/sos] failed", error);
    return NextResponse.json(
      { error: "The SOS service is temporarily unavailable. Please call 100 or 102." },
      { status: 503 },
    );
  }
}
