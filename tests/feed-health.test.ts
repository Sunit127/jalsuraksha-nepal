import { describe, expect, it } from "vitest";
import { FEED_FAIL_GRACE_MS, FEED_STALE_MS, feedHealth, feedHealthMessage } from "@/lib/hydromet/feed-health";

const NOW = Date.parse("2026-08-01T06:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const base = { ok: true, riverStations: 12, freshRiver: 9 };

describe("feedHealth", () => {
  it("is ok after a recent successful sync with fresh gauges", () => {
    expect(feedHealth({ ...base, at: ago(5 * 60_000) }, NOW)).toEqual({ status: "ok" });
    expect(feedHealthMessage({ status: "ok" })).toBeNull();
  });

  it("reports when no sync ever ran", () => {
    expect(feedHealth(null, NOW).status).toBe("never");
  });

  it("ignores a short failure but flags a long one", () => {
    const blip = feedHealth({ ...base, ok: false, at: ago(60_000), lastOkAt: ago(12 * 60_000), error: "timeout" }, NOW);
    expect(blip.status).toBe("ok");
    const long = feedHealth({ ...base, ok: false, at: ago(60_000), lastOkAt: ago(FEED_FAIL_GRACE_MS + 60_000), error: "BIPAD 502" }, NOW);
    expect(long.status).toBe("failing");
    expect(feedHealthMessage(long)).toContain("BIPAD 502");
    expect(feedHealth({ ...base, ok: false, at: ago(60_000), error: "x" }, NOW).status).toBe("failing");
  });

  it("flags a sync that has not run for a while", () => {
    expect(feedHealth({ ...base, at: ago(FEED_STALE_MS + 1) }, NOW).status).toBe("stale");
  });

  it("flags DHM gauges that all stopped reporting", () => {
    const h = feedHealth({ ...base, freshRiver: 0, at: ago(60_000) }, NOW);
    expect(h).toEqual({ status: "no_fresh", riverStations: 12 });
    expect(feedHealthMessage(h)).toContain("12 DHM river gauges");
  });
});
