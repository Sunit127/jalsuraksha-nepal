import { after, NextResponse, type NextRequest } from "next/server";
import { fcmConfigured, sendFcm } from "@/lib/services/fcm";
import { clientIp, rateLimit } from "@/lib/utilities/rate-limit";
import { fcmTokenSchema } from "@/lib/validation/schemas";

/** Long enough to close the app and lock the phone. */
const TEST_DELAY_MS = 15_000;
export const maxDuration = 60;

/**
 * "Test the alarm" from the phone setup checklist: sends one flood-alarm
 * notification to the calling Android app only (its own FCM token), after a
 * short delay so the person can close the app and lock the phone first.
 * Nothing is stored and no one else is notified.
 */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`push-test:${clientIp(request.headers)}`, 5, 10 * 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many tests. Try again in a few minutes." }, { status: 429 });
  if (!fcmConfigured()) return NextResponse.json({ error: "App alerts are not enabled on the server." }, { status: 404 });
  const parsed = fcmTokenSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const token = parsed.data.fcmToken;

  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, TEST_DELAY_MS));
    const result = await sendFcm(
      token,
      {
        title: "TEST FLOOD ALARM · परीक्षण — no danger",
        body: "This is only a test of the JalSuraksha alarm. यो परीक्षण मात्र हो।",
        tag: "alarm-test",
        url: "/citizen/profile",
        urgent: true,
        alertId: "",
      },
      120,
    );
    console.info("[push-test] result", result);
  });
  return NextResponse.json({ ok: true, delayS: TEST_DELAY_MS / 1000 }, { status: 202 });
}
