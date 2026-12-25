import "server-only";

import { createSign } from "node:crypto";

/**
 * Firebase Cloud Messaging (HTTP v1) for the Android app. Browser devices
 * use Web Push (lib/services/push.ts); app installs register an FCM token
 * stored in push_subscriptions with an "fcm:" endpoint prefix.
 *
 * FIREBASE_SERVICE_ACCOUNT holds the service-account JSON (Firebase console
 * → Project settings → Service accounts → Generate new private key).
 */
export const FCM_PREFIX = "fcm:";
/** Created by the app in MainActivity.java: siren on the alarm stream. */
export const FLOOD_ALARM_CHANNEL = "flood-alarm";
/** Also created there: news about the person's own SOS, with the normal notification sound. */
export const SOS_UPDATES_CHANNEL = "sos-updates";
/** Also created there: a rescue crew's new missions. */
export const MISSIONS_CHANNEL = "missions";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export function readServiceAccount(env: Record<string, string | undefined> = process.env): ServiceAccount | null {
  const raw = env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!sa.project_id || !sa.client_email || !sa.private_key) return null;
    // Env UIs often store the key's newlines escaped.
    return { project_id: sa.project_id, client_email: sa.client_email, private_key: sa.private_key.replace(/\\n/g, "\n") };
  } catch {
    return null;
  }
}

export function fcmConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return readServiceAccount(env) !== null;
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** Signed JWT assertion for Google's OAuth token endpoint (RS256). */
export function serviceAccountAssertion(sa: ServiceAccount, nowS = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowS,
      exp: nowS + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`;
}

let cached: { token: string; expires: number } | null = null;

async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: serviceAccountAssertion(sa),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export type FcmAlert = { title: string; body: string; tag: string; url: string; urgent: boolean; alertId: string; kind?: "sos" | "mission" };

/** iOS: the siren in the app bundle (ios/App/App/siren.wav, under 30 s as iOS requires). */
export const IOS_SIREN = "siren.wav";

/**
 * A notification message, so the phone shows and rings it even when the app
 * is closed; `data` carries what the app needs when it is open/tapped.
 *  - Android: the siren channel ("flood-alarm") at max priority.
 *  - iOS (APNs via FCM): urgent alerts play the siren and are time-sensitive,
 *    so they break through Focus and notification summaries.
 */
export function fcmMessage(token: string, alert: FcmAlert, ttlSeconds: number, now = Date.now()) {
  const { kind } = alert;
  return {
    message: {
      token,
      notification: { title: alert.title, body: alert.body },
      data: { alertId: alert.alertId, url: alert.url, urgent: alert.urgent ? "1" : "0", ...(kind && { kind, tag: alert.tag }) },
      android: {
        priority: "HIGH",
        ttl: `${ttlSeconds}s`,
        notification: {
          channel_id: kind === "sos" ? SOS_UPDATES_CHANNEL : kind === "mission" ? MISSIONS_CHANNEL : FLOOD_ALARM_CHANNEL,
          tag: alert.tag,
          notification_priority: "PRIORITY_MAX",
          visibility: "PUBLIC",
          default_sound: Boolean(kind),
          ...(!kind && { sound: "siren" }),
        },
      },
      apns: {
        headers: {
          "apns-priority": "10",
          "apns-push-type": "alert",
          "apns-expiration": String(Math.floor(now / 1000) + ttlSeconds),
          // Same tag replaces the earlier notification for this alert (like Android's tag).
          "apns-collapse-id": alert.tag.slice(0, 64),
        },
        payload: {
          aps: {
            sound: alert.urgent ? IOS_SIREN : "default",
            "interruption-level": alert.urgent || kind ? "time-sensitive" : "active",
            "thread-id": kind === "sos" ? "sos-updates" : kind === "mission" ? "missions" : "flood-alerts",
          },
        },
      },
    },
  };
}

export type FcmResult = "sent" | "gone" | "failed";

export async function sendFcm(token: string, alert: FcmAlert, ttlSeconds: number): Promise<FcmResult> {
  const sa = readServiceAccount();
  if (!sa) return "failed";
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(sa)}`, "Content-Type": "application/json" },
    body: JSON.stringify(fcmMessage(token, alert, ttlSeconds)),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return "sent";
  // App uninstalled / token rotated.
  if (res.status === 404) return "gone";
  const text = await res.text().catch(() => "");
  if (/UNREGISTERED|registration-token-not-registered/i.test(text)) return "gone";
  console.error("[fcm] send failed", res.status, text.slice(0, 200));
  return "failed";
}
