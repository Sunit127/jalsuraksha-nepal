import { generateKeyPairSync, createVerify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fcmConfigured, fcmMessage, readServiceAccount, serviceAccountAssertion } from "@/lib/services/fcm";
import { fcmTokenSchema } from "@/lib/validation/schemas";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const sa = { project_id: "jalsuraksha", client_email: "push@jalsuraksha.iam.gserviceaccount.com", private_key: pem };

describe("readServiceAccount", () => {
  it("reads the JSON and unescapes newlines stored by env UIs", () => {
    const escaped = JSON.stringify({ ...sa, private_key: pem.replace(/\n/g, "\\n") });
    expect(readServiceAccount({ FIREBASE_SERVICE_ACCOUNT: escaped })?.private_key).toBe(pem);
  });
  it("is off when missing or incomplete", () => {
    expect(fcmConfigured({})).toBe(false);
    expect(fcmConfigured({ FIREBASE_SERVICE_ACCOUNT: "{\"project_id\":\"x\"}" })).toBe(false);
    expect(fcmConfigured({ FIREBASE_SERVICE_ACCOUNT: "not json" })).toBe(false);
  });
});

describe("serviceAccountAssertion", () => {
  it("is an RS256 JWT for the FCM scope, verifiable with the account's public key", () => {
    const jwt = serviceAccountAssertion(sa, 1_800_000_000);
    const [h, c, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims).toMatchObject({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      exp: 1_800_000_000 + 3600,
    });
    const v = createVerify("RSA-SHA256");
    v.update(`${h}.${c}`);
    expect(v.verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
  });
});

describe("fcmMessage", () => {
  it("rings the siren channel at max priority with the alert's data", () => {
    const m = fcmMessage("tok", { title: "DANGER", body: "Move", tag: "alert:a1", url: "/citizen/alerts?alert=a1", urgent: true, alertId: "a1" }, 600);
    expect(m.message.android).toMatchObject({
      priority: "HIGH",
      ttl: "600s",
      notification: { channel_id: "flood-alarm", sound: "siren", tag: "alert:a1", notification_priority: "PRIORITY_MAX" },
    });
    expect(m.message.data).toEqual({ alertId: "a1", url: "/citizen/alerts?alert=a1", urgent: "1" });
  });

  it("sends news about someone's own SOS with a normal sound, not the siren", () => {
    const m = fcmMessage("tok", { title: "On the way", body: "b", tag: "sos:SOS-NEP-1000", url: "/x", urgent: false, alertId: "", kind: "sos" }, 600).message;
    expect(m.android.notification).toMatchObject({ channel_id: "sos-updates", default_sound: true });
    expect(m.android.notification).not.toHaveProperty("sound");
    expect(m.data).toMatchObject({ kind: "sos", tag: "sos:SOS-NEP-1000", urgent: "0" });
    expect(m.apns.payload.aps).toMatchObject({ sound: "default", "interruption-level": "time-sensitive" });
  });

  it("tells a rescue crew about a mission on its own channel, without the siren", () => {
    const m = fcmMessage("tok", { title: "NEW MISSION", body: "b", tag: "mission:1", url: "/rescue", urgent: false, alertId: "", kind: "mission" }, 600).message;
    expect(m.android.notification).toMatchObject({ channel_id: "missions", default_sound: true, tag: "mission:1" });
    expect(m.android.notification).not.toHaveProperty("sound");
    expect(m.data).toMatchObject({ kind: "mission", url: "/rescue" });
    expect(m.apns.payload.aps).toMatchObject({ sound: "default", "interruption-level": "time-sensitive" });
  });

  it("plays the bundled siren on iPhones for urgent alerts, time-sensitive, expiring with the alert", () => {
    const now = 1_800_000_000_000;
    const urgent = fcmMessage("tok", { title: "DANGER", body: "Move", tag: "alert:a1", url: "/x", urgent: true, alertId: "a1" }, 600, now);
    expect(urgent.message.apns).toEqual({
      headers: {
        "apns-priority": "10",
        "apns-push-type": "alert",
        "apns-expiration": String(1_800_000_000 + 600),
        "apns-collapse-id": "alert:a1",
      },
      payload: { aps: { sound: "siren.wav", "interruption-level": "time-sensitive", "thread-id": "flood-alerts" } },
    });
    const info = fcmMessage("tok", { title: "INFO", body: "Note", tag: "alert:a2", url: "/x", urgent: false, alertId: "a2" }, 600, now);
    expect(info.message.apns.payload.aps).toMatchObject({ sound: "default", "interruption-level": "active" });
  });

  it("keeps the APNs collapse id within Apple's 64-byte limit", () => {
    const m = fcmMessage("tok", { title: "t", body: "b", tag: `alert:${"x".repeat(100)}`, url: "/x", urgent: true, alertId: "a" }, 60);
    expect(m.message.apns.headers["apns-collapse-id"].length).toBe(64);
  });
});

describe("fcmTokenSchema", () => {
  it("accepts FCM tokens and rejects junk", () => {
    expect(fcmTokenSchema.safeParse({ fcmToken: "dQw4w9WgXcQ:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx" }).success).toBe(true);
    expect(fcmTokenSchema.safeParse({ fcmToken: "<script>alert(1)</script>xxxxxxxxxx" }).success).toBe(false);
    expect(fcmTokenSchema.safeParse({ fcmToken: "short" }).success).toBe(false);
  });
});
