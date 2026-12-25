import "server-only";

import webpush, { WebPushError } from "web-push";
import { FCM_PREFIX, fcmConfigured, sendFcm } from "@/lib/services/fcm";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Alert } from "@/types/domain";

/** What the service worker receives (keep in sync with public/sw.js). */
export type AlertPushPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
  urgent: boolean;
  /** Lets open pages fetch the alert straight away and ring their siren. */
  alertId: string;
  /** "sos": news about someone's own SOS, with a normal sound instead of the siren. "mission": a rescue crew's new mission. */
  kind?: "sos" | "mission";
};

const SEVERITY_RANK: Record<Alert["severity"], number> = { info: 0, watch: 1, high: 2, danger: 3 };

/** True when an existing alert's update makes it more severe (e.g. WARNING → DANGER). */
export function isEscalation(before: Alert["severity"], after: Alert["severity"]): boolean {
  return SEVERITY_RANK[after] > SEVERITY_RANK[before];
}

const MAX_TTL_S = 24 * 3600;
const BATCH = 25;

export function pushConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

type PushableAlert = Pick<Alert, "id" | "title" | "description" | "severity" | "source_type" | "is_active" | "expires_at">;

/** Same visibility rule as the citizen app: no simulated alerts in live mode. */
export function shouldPushAlert(alert: PushableAlert, dataMode: "live" | "simulation", now = Date.now()): boolean {
  if (!alert.is_active) return false;
  if (alert.expires_at && new Date(alert.expires_at).getTime() <= now) return false;
  return dataMode === "simulation" || alert.source_type !== "simulated";
}

/**
 * Nepali word for each level. The server does not know each phone's language,
 * so lock-screen titles carry both: "DANGER · खतरा — …".
 */
const SEVERITY_NE: Record<Alert["severity"], string> = { info: "जानकारी", watch: "सतर्क", high: "उच्च", danger: "खतरा" };

export function alertPushPayload(alert: PushableAlert): AlertPushPayload {
  const body = alert.description.length > 180 ? `${alert.description.slice(0, 180)}…` : alert.description;
  return {
    title: `${alert.severity.toUpperCase()} FLOOD ALERT · बाढी ${SEVERITY_NE[alert.severity]} — ${alert.title}`,
    body,
    // Same tag as the in-page notification, so the two replace each other.
    tag: `alert:${alert.id}`,
    // ?alert= makes the in-app siren ring for it even on a first visit.
    url: `/citizen/alerts?alert=${encodeURIComponent(alert.id)}`,
    urgent: alert.severity === "danger" || alert.severity === "high",
    alertId: alert.id,
  };
}

/** One alert for the iPhone app's flood watch; `rank` lets it ring again when an alert gets more severe. */
export function alertFeedItem(alert: PushableAlert) {
  const { title, body, urgent } = alertPushPayload(alert);
  return { id: alert.id, title, body, urgent, rank: SEVERITY_RANK[alert.severity] };
}

/** Seconds the push service keeps trying to deliver (until the alert expires, max 24 h). */
export function pushTtlSeconds(alert: Pick<Alert, "expires_at">, now = Date.now()): number {
  if (!alert.expires_at) return MAX_TTL_S;
  return Math.max(60, Math.min(MAX_TTL_S, Math.round((new Date(alert.expires_at).getTime() - now) / 1000)));
}

type PushResult = { sent: number; removed: number; failed: number };
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Web Push for browsers, FCM for the apps. Subscriptions the push service
 * reports as gone are deleted.
 */
async function deliver(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  subs: Subscription[],
  content: AlertPushPayload,
  ttl: number,
): Promise<PushResult> {
  const web = pushConfigured();
  const fcm = fcmConfigured();
  if (web) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "https://jalsuraksha-nepal.vercel.app",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    );
  }
  const payload = JSON.stringify(content);
  const options = { TTL: ttl, urgency: "high" as const, timeout: 10_000 };
  const gone: string[] = [];
  const delivered: string[] = [];
  let failed = 0;

  const list = subs.filter((s) => (s.endpoint.startsWith(FCM_PREFIX) ? fcm : web));
  for (let i = 0; i < list.length; i += BATCH) {
    await Promise.all(
      list.slice(i, i + BATCH).map(async (s) => {
        try {
          if (s.endpoint.startsWith(FCM_PREFIX)) {
            const r = await sendFcm(s.endpoint.slice(FCM_PREFIX.length), content, ttl);
            if (r === "sent") delivered.push(s.id);
            else if (r === "gone") gone.push(s.id);
            else failed += 1;
            return;
          }
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options);
          delivered.push(s.id);
        } catch (error) {
          if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) gone.push(s.id);
          else {
            failed += 1;
            console.error("[push] send failed", error instanceof WebPushError ? error.statusCode : error);
          }
        }
      }),
    );
  }
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  if (delivered.length) {
    await admin.from("push_subscriptions").update({ last_sent_at: new Date().toISOString() }).in("id", delivered);
  }
  return { sent: delivered.length, removed: gone.length, failed };
}

/** Sends an alert to every subscribed device. Never throws. */
export async function sendAlertPush(alert: PushableAlert): Promise<PushResult> {
  const none = { sent: 0, removed: 0, failed: 0 };
  if (!pushConfigured() && !fcmConfigured()) return none;
  try {
    const admin = createSupabaseAdminClient();
    const { data: mode } = await admin.from("app_settings").select("value").eq("key", "data_mode").maybeSingle();
    if (!shouldPushAlert(alert, mode?.value === "simulation" ? "simulation" : "live")) return none;
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth");
    return await deliver(admin, subs ?? [], alertPushPayload(alert), pushTtlSeconds(alert));
  } catch (error) {
    console.error("[push] alert push failed", error);
    return none;
  }
}

/** Sends to one person's own devices only. */
export async function pushToUser(userId: string, content: AlertPushPayload, ttl: number): Promise<PushResult> {
  const admin = createSupabaseAdminClient();
  const { data: subs, error } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  if (error) throw new Error(error.message);
  return deliver(admin, subs ?? [], content, ttl);
}
