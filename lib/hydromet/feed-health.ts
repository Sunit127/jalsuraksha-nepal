/**
 * Is the official river data still flowing? The DHM sync runs every ~10
 * minutes while anyone uses the app. Staff are warned when it keeps failing,
 * has not run for a while, or runs but DHM itself has no recent readings —
 * in each case risk levels and automatic gauge alerts may be out of date.
 */
export type FeedSummary = {
  at: string;
  ok: boolean;
  /** Last sync that succeeded (kept across failures). */
  lastOkAt?: string;
  riverStations: number;
  freshRiver: number;
  error?: string;
};

export type FeedHealth =
  | { status: "ok" }
  | { status: "never" }
  | { status: "failing"; sinceMs: number; error: string }
  | { status: "stale"; ageMs: number }
  | { status: "no_fresh"; riverStations: number };

/** A sync older than this means nobody has triggered one (or it hangs). */
export const FEED_STALE_MS = 45 * 60_000;
/** Failures shorter than this are usually a blip at the BIPAD portal. */
export const FEED_FAIL_GRACE_MS = 30 * 60_000;

export function feedHealth(sync: FeedSummary | null | undefined, now = Date.now()): FeedHealth {
  if (!sync?.at) return { status: "never" };
  const age = now - new Date(sync.at).getTime();
  if (!sync.ok) {
    const lastOk = sync.lastOkAt ? new Date(sync.lastOkAt).getTime() : Number.NaN;
    const sinceMs = Number.isFinite(lastOk) ? now - lastOk : Number.POSITIVE_INFINITY;
    if (sinceMs >= FEED_FAIL_GRACE_MS) return { status: "failing", sinceMs, error: sync.error ?? "unknown error" };
  }
  if (age >= FEED_STALE_MS) return { status: "stale", ageMs: age };
  if (sync.ok && sync.riverStations > 0 && sync.freshRiver === 0) return { status: "no_fresh", riverStations: sync.riverStations };
  return { status: "ok" };
}

/** One sentence for staff, or null when everything is fine. */
export function feedHealthMessage(h: FeedHealth): string | null {
  const mins = (ms: number) => (Number.isFinite(ms) ? `${Math.round(ms / 60_000)} min` : "a long time");
  switch (h.status) {
    case "ok":
      return null;
    case "never":
      return "Official DHM river data has not been loaded yet. Risk levels are not based on live gauges.";
    case "failing":
      return `DHM river data has failed to update for ${mins(h.sinceMs)} (${h.error}). Risk levels and automatic gauge alerts may be out of date — check hydrology.gov.np directly.`;
    case "stale":
      return `DHM river data was last checked ${mins(h.ageMs)} ago. Risk levels may be out of date.`;
    case "no_fresh":
      return `None of the ${h.riverStations} DHM river gauges has reported in the last few hours. Risk levels are not based on current river levels — check hydrology.gov.np directly.`;
  }
}
