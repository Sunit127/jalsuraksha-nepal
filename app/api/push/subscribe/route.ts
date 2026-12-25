import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { FCM_PREFIX, fcmConfigured } from "@/lib/services/fcm";
import { pushConfigured } from "@/lib/services/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";
import { fcmTokenSchema, pushSubscriptionSchema } from "@/lib/validation/schemas";

/**
 * Saves (POST) or removes (DELETE) this device's push subscription for
 * lock-screen flood alerts: a browser's Web Push subscription, or the
 * Android app's FCM token. Guests may subscribe; a signed-in user is linked.
 */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`push:${clientIp(request.headers)}`, 20, 10 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const body = (await request.json().catch(() => null)) as unknown;
  // Android app: an FCM token (stored with an "fcm:" endpoint; no Web Push keys).
  const app = fcmTokenSchema.safeParse(body);
  if (app.success && !fcmConfigured()) return NextResponse.json({ error: "App alerts are not enabled." }, { status: 404 });
  if (!app.success && !pushConfigured()) return NextResponse.json({ error: "Push alerts are not enabled." }, { status: 404 });
  const web = app.success ? null : pushSubscriptionSchema.safeParse(body);
  if (web && !web.success) return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  const row = app.success
    ? { endpoint: `${FCM_PREFIX}${app.data.fcmToken}`, p256dh: "fcm", auth: "fcm" }
    : { endpoint: web!.data!.endpoint, p256dh: web!.data!.keys.p256dh, auth: web!.data!.keys.auth };

  const session = await getSessionContext();
  try {
    const { error } = await createSupabaseAdminClient()
      .from("push_subscriptions")
      .upsert(
        {
          ...row,
          // Guests too: their (anonymous) session owns their SOS, so news about it reaches this device.
          user_id: session.userId,
        },
        { onConflict: "endpoint" },
      );
    if (error) {
      console.error("[api/push] save failed", error.message);
      return NextResponse.json({ error: "Could not turn on alerts." }, { status: 500 });
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("[api/push] save failed", error);
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  const limit = await rateLimit(`push:${clientIp(request.headers)}`, 20, 10 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    await createSupabaseAdminClient().from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/push] delete failed", error);
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }
}
