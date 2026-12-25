"use client";

import { nativePushAvailable } from "@/lib/native/app";
import { floodWatchAvailable, trackSosInBackground } from "@/lib/native/flood-watch";
import { linkNativePush } from "@/lib/native/push";
import { isMySos } from "@/lib/utilities/my-sos";
import { enablePushAlerts, linkPushSubscription, readPushState } from "@/lib/utilities/push-alerts";

/** "off" can be turned on with a tap; "unavailable" means keep the page open. */
export type SosNoticeState = "on" | "off" | "blocked" | "unavailable";

/**
 * Makes news about this SOS reach the phone when the page is closed:
 *  - iPhone app without Apple push: the app itself asks for updates.
 *  - Other apps and browsers: push, sent to the devices of the SOS's owner.
 *    The session often starts with the SOS, after this device subscribed, so
 *    the subscription is saved again to belong to the same person.
 */
export async function linkSosNotices(ref: string, token: string, hasOwner: boolean): Promise<SosNoticeState> {
  try {
    if (floodWatchAvailable()) return await trackSosInBackground(ref, token);
    // Opened from a shared link: push goes to the sender's devices, not to this one.
    if (!hasOwner || !(await isMySos(ref))) return "unavailable";
    if (nativePushAvailable()) return (await linkNativePush()) ? "on" : "blocked";
    const push = await readPushState();
    if (push === "on") return (await linkPushSubscription()) ? "on" : "unavailable";
    return push === "off" ? "off" : push === "denied" ? "blocked" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Call from a tap: browsers only ask for permission then. */
export async function enableSosNotices(ref: string, token: string, hasOwner: boolean): Promise<SosNoticeState> {
  await enablePushAlerts().catch(() => undefined);
  return linkSosNotices(ref, token, hasOwner);
}
