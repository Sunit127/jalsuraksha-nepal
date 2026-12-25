import { describe, expect, it } from "vitest";
import { becameNearby, sosStep, sosUpdateKey, sosUpdateText, type SosState } from "@/lib/utilities/sos-updates";
import { timelineTimes } from "@/lib/utilities/status";

const NOW = Date.parse("2026-12-25T10:00:00Z");
const trip: SosState = {
  status: "en_route",
  assignment: { status: "en_route", assigned_at: "2026-12-25T09:00:00Z", en_route_at: "2026-12-25T09:30:00Z" },
  team: "R-1",
  position: { distanceM: 3000, updatedAt: "2026-12-25T09:59:00Z" },
};

describe("sosStep", () => {
  it("follows the SOS status", () => {
    expect(sosStep({ status: "received", assignment: null, team: null, position: null }, NOW)).toBe("received");
    expect(sosStep(trip, NOW)).toBe("en_route");
  });
  it("says almost there only for a fresh position from this trip", () => {
    const at = (updatedAt: string) => sosStep({ ...trip, position: { distanceM: 400, updatedAt } }, NOW);
    expect(at("2026-12-25T09:59:00Z")).toBe("nearby");
    expect(at("2026-12-25T09:29:00Z")).toBe("en_route");
    expect(sosStep({ ...trip, position: { distanceM: 400, updatedAt: "2026-12-25T09:35:00Z" } }, NOW + 3_600_000)).toBe("en_route");
  });
  it("says the team cannot come once it cancelled, until another one is assigned", () => {
    const cancelled = { ...trip, status: "acknowledged" as const, assignment: { ...trip.assignment!, status: "cancelled" as const } };
    expect(sosStep(cancelled, NOW)).toBe("reassigning");
    expect(sosStep({ ...cancelled, status: "cancelled" }, NOW)).toBe("cancelled");
  });
});

describe("sosUpdateKey", () => {
  it("is new when a different team is assigned", () => {
    const first = { ...trip, status: "assigned" as const };
    const second = { ...first, assignment: { ...first.assignment!, assigned_at: "2026-12-25T09:50:00Z" } };
    expect(sosUpdateKey(first, NOW)).not.toBe(sosUpdateKey(second, NOW));
    expect(sosUpdateKey(first, NOW)).toBe(sosUpdateKey({ ...first }, NOW + 1000));
  });
});

describe("sosUpdateText", () => {
  it("names the team, and stays quiet about what the sender did", () => {
    expect(sosUpdateText("en_route", "R-1")?.title).toBe("Team R-1 is on the way · टोली R-1 आउँदैछ");
    expect(sosUpdateText("received", null)).toBeNull();
    expect(sosUpdateText("cancelled", "R-1")).toBeNull();
  });
});

describe("becameNearby", () => {
  const sos = { lat: 27.7, lng: 84.4 };
  const near = { lat: 27.702, lng: 84.4 };
  const far = { lat: 27.75, lng: 84.4 };
  const started = "2026-12-25T09:30:00Z";
  const was = (position: typeof sos, updatedAt = "2026-12-25T09:40:00Z") => ({ position, updatedAt });
  it("is true once, when the team comes within reach", () => {
    expect(becameNearby(was(far), near, sos, started)).toBe(true);
    expect(becameNearby(was(near), near, sos, started)).toBe(false);
    expect(becameNearby(was(far), far, sos, started)).toBe(false);
  });
  it("ignores where the team was before this trip", () => {
    expect(becameNearby(was(near, "2026-12-25T09:00:00Z"), near, sos, started)).toBe(true);
    expect(becameNearby(null, near, sos, started)).toBe(true);
  });
});

describe("timelineTimes", () => {
  const h = (to_status: "received" | "acknowledged" | "assigned" | "en_route", minute: number) => ({ to_status, created_at: `09:${minute}` });
  it("drops a cancelled team's steps", () => {
    const history = [h("received", 10), h("acknowledged", 11), h("assigned", 12), h("en_route", 13), h("acknowledged", 14)];
    expect(timelineTimes(history)).toEqual({ received: "09:10", notified: "09:11" });
    expect(timelineTimes([...history, h("assigned", 15)])).toMatchObject({ assigned: "09:15" });
    expect(timelineTimes([h("received", 10), h("assigned", 12)])).toMatchObject({ assigned: "09:12" });
  });
});
