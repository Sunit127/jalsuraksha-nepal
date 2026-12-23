import { describe, expect, it } from "vitest";
import { isEarlyWarning, rainLevel, summarizeHourly } from "@/lib/hydromet/forecast";
import { fetchRiverForecast, isFlowWarning, summarizeFlow } from "@/lib/hydromet/forecast";

describe("rain forecast", () => {
  it("uses DHM/IMD 24-hour bands", () => {
    expect(rainLevel(1)).toBe("none");
    expect(rainLevel(20)).toBe("moderate");
    expect(rainLevel(70)).toBe("heavy");
    expect(rainLevel(120)).toBe("very_heavy");
    expect(rainLevel(210)).toBe("extreme");
  });
  it("sums the next 24/48 h and rates by the wettest day", () => {
    const times = Array.from({ length: 48 }, (_, i) => `t${i}`);
    const mm = [...Array(24).fill(0.5), ...Array(24).fill(3)];
    const s = summarizeHourly(times, mm);
    expect(s.next24Mm).toBe(12);
    expect(s.next48Mm).toBe(84);
    expect(s.level).toBe("heavy");
    expect(s.peakAt).toBe("t24");
    expect(isEarlyWarning(s)).toBe(true);
  });
});

describe("river-flow forecast (GloFAS)", () => {
  // 92 past days at ~100 m³/s (max 140), then today + 6 days ahead.
  const past = Array.from({ length: 92 }, (_, i) => (i === 40 ? 140 : 100));
  const dates = (n: number, start = Date.UTC(2026, 6, 1)) =>
    Array.from({ length: n }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  const times = dates(99);
  const today = times[92];

  it("flags a sharp rise to the highest flow in three months", () => {
    const f = summarizeFlow(times, [...past, 100, 130, 180, 220, 200, 160, 120], today)!;
    expect(f.trend).toBe("rising_fast");
    expect(f.peakM3s).toBe(220);
    expect(f.peakDate).toBe(times[95]);
    expect(f.highest90d).toBe(true);
    expect(isFlowWarning(f)).toBe(true);
    expect(f.days).toHaveLength(7);
  });

  it("calls a small change steady and a drop falling", () => {
    const steady = summarizeFlow(times, [...past, 100, 104, 108, 103, 99, 97, 96], today)!;
    expect(steady.trend).toBe("steady");
    expect(isFlowWarning(steady)).toBe(false);
    const falling = summarizeFlow(times, [...past, 100, 95, 85, 75, 70, 66, 60], today)!;
    expect(falling.trend).toBe("falling");
    expect(falling.peakDate).toBeNull();
  });

  it("a moderate rise only warns when it is unusually high", () => {
    const f = summarizeFlow(times, [...past, 100, 110, 125, 120, 110, 100, 95], today)!;
    expect(f.trend).toBe("rising");
    expect(f.highest90d).toBe(false);
    expect(isFlowWarning(f)).toBe(false);
  });

  it("returns null without a value for today", () => {
    expect(summarizeFlow(times, [...past, null, 1, 2, 3, 4, 5, 6], today)).toBeNull();
    expect(summarizeFlow([], [], today)).toBeNull();
  });

  it("requests every gauge in one call and maps results back in order", async () => {
    let url = "";
    const fetchImpl = (async (input: string) => {
      url = input;
      return new Response(
        JSON.stringify([
          { daily: { time: times, river_discharge: [...past, 100, 130, 180, 220, 200, 160, 120] } },
          { daily: { time: times, river_discharge: [...past, 100, 100, 100, 100, 100, 100, 100] } },
        ]),
      );
    }) as unknown as typeof fetch;
    const res = await fetchRiverForecast(
      [
        { id: "s1", name: "Narayani at Devghat", latitude: 27.74, longitude: 84.43 },
        { id: "s2", name: "Rapti at Bhandara", latitude: 27.58, longitude: 84.62 },
      ],
      fetchImpl,
      new Date(`${today}T06:00:00Z`),
    );
    expect(url).toContain("flood-api.open-meteo.com");
    expect(url).toContain("daily=river_discharge");
    expect(res.stations.map((s) => [s.stationId, s.trend])).toEqual([
      ["s1", "rising_fast"],
      ["s2", "steady"],
    ]);
  });
});
