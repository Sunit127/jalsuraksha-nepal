import { describe, expect, it } from "vitest";
import { sortRescueQueue } from "@/lib/utilities/rescue-queue";

const at = (id: string, effective_priority: "critical" | "high" | "low" | null, latitude: number, created_at: string) => ({
  id, effective_priority, latitude, longitude: 84.4, created_at,
});

describe("sortRescueQueue", () => {
  const items = [
    at("low-near", "low", 27.7, "2026-12-24T01:00:00Z"),
    at("critical-far", "critical", 27.9, "2026-12-24T03:00:00Z"),
    at("critical-near", "critical", 27.71, "2026-12-24T04:00:00Z"),
    at("unknown", null, 27.8, "2026-12-24T01:00:00Z"),
    at("high", "high", 28.5, "2026-12-24T01:00:00Z"),
  ];

  it("puts urgency before distance", () => {
    expect(sortRescueQueue(items, { lat: 27.7, lng: 84.4 }).map((s) => s.id)).toEqual([
      "critical-near", "critical-far", "high", "low-near", "unknown",
    ]);
  });

  it("falls back to the longest waiting without a team position", () => {
    const sorted = sortRescueQueue(items, null);
    expect(sorted.map((s) => s.id).slice(0, 2)).toEqual(["critical-far", "critical-near"]);
    expect(sorted[0].distanceM).toBeNull();
  });
});
