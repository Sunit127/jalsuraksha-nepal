"use client";

import { missionNoticeKey } from "@/app/rescue/actions";
import { nativePushAvailable } from "@/lib/native/app";
import { floodWatchAvailable, floodWatchStatus, trackMissionsInBackground, untrackMissions } from "@/lib/native/flood-watch";
import { linkNativePush, unlinkNativePush } from "@/lib/native/push";
import { enablePushAlerts, linkPushSubscription, readPushState, unlinkPushSubscription } from "@/lib/utilities/push-alerts";

/** "unavailable": only the open portal announces missions. */
export type MissionNoticeState = "on" | "off" | "blocked" | "unavailable";

async function trackOnIphone(): Promise<MissionNoticeState> {
  const key = await missionNoticeKey();
  return key ? trackMissionsInBackground(key) : "unavailable";
}

/** Links this device to the signed-in crew member, if notices are allowed here. */
export async function linkMissionNotices(): Promise<MissionNoticeState> {
  try {
    if (floodWatchAvailable()) {
      const status = await floodWatchStatus();
      // An app version from before this existed.
      if (status?.missions === undefined) return "unavailable";
      // Uses battery all day, so the person turns it on. Then the key is renewed on each visit.
      return status.missions ? await trackOnIphone() : "off";
    }
    if (nativePushAvailable()) return (await linkNativePush()) ? "on" : "blocked";
    const push = await readPushState();
    if (push === "on") return (await linkPushSubscription()) ? "on" : "unavailable";
    return push === "off" ? "off" : push === "denied" ? "blocked" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Call from a tap: browsers only ask for permission then. */
export async function enableMissionNotices(): Promise<MissionNoticeState> {
  try {
    if (floodWatchAvailable()) return await trackOnIphone();
    await enablePushAlerts().catch(() => undefined);
    return await linkMissionNotices();
  } catch {
    return "unavailable";
  }
}

/** Before signing out: missions say where someone needs help, so this device must stop getting them. */
export async function forgetMissionNotices(): Promise<void> {
  if (floodWatchAvailable()) await untrackMissions();
  else if (nativePushAvailable()) await unlinkNativePush();
  else await unlinkPushSubscription().catch(() => undefined);
}
