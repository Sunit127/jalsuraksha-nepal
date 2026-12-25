"use client";

import { toast } from "sonner";

const PORTAL = "/rescue";

/** A mission arrived with the app open. The portal announces its own; other pages show it here. */
export function announceMission(title: string, body: string) {
  if (window.location.pathname.startsWith(PORTAL)) return;
  toast.error(title, {
    description: body,
    duration: 30_000,
    // Called from native push code, where there is no router.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    action: { label: "Open", onClick: () => window.location.assign(PORTAL) },
  });
  navigator.vibrate?.([200, 100, 200]);
}
