/**
 * Rain forecast early warning from Open-Meteo (free, no key; ECMWF/GFS and
 * other models blended). Live DHM gauges say what the rivers are doing now;
 * the forecast says how much rain is coming in the next 24–48 h, so people
 * can be warned before the rivers rise.
 *
 * Bands are the 24-hour rainfall categories used by DHM Nepal and IMD.
 */
export type RainLevel = "none" | "light" | "moderate" | "heavy" | "very_heavy" | "extreme";

export type ZoneRainForecast = {
  zoneId: string;
  zoneName: string;
  next24Mm: number;
  next48Mm: number;
  peakMmPerHour: number;
  /** Local time (Asia/Kathmandu, ISO without offset) of the wettest hour. */
  peakAt: string | null;
  level: RainLevel;
};

export type RainForecast = {
  at: string;
  ok: boolean;
  source: string;
  zones: ZoneRainForecast[];
  error?: string;
};

export const FORECAST_SOURCE = "Open-Meteo weather forecast (ECMWF, GFS and other models)";
export const FORECAST_MAX_AGE_MS = 60 * 60_000;
const API = "https://api.open-meteo.com/v1/forecast";

export const RAIN_LEVEL_LABEL: Record<RainLevel, string> = {
  none: "No rain expected",
  light: "Light rain",
  moderate: "Moderate rain",
  heavy: "Heavy rain",
  very_heavy: "Very heavy rain",
  extreme: "Extremely heavy rain",
};

/** 24-hour total → category (DHM/IMD bands, mm). */
export function rainLevel(mm24: number): RainLevel {
  if (mm24 >= 204.5) return "extreme";
  if (mm24 >= 115.6) return "very_heavy";
  if (mm24 >= 64.5) return "heavy";
  if (mm24 >= 15.6) return "moderate";
  if (mm24 >= 2.5) return "light";
  return "none";
}

const ORDER: RainLevel[] = ["none", "light", "moderate", "heavy", "very_heavy", "extreme"];

/** The more severe of two levels. */
export function maxLevel(a: RainLevel, b: RainLevel): RainLevel {
  return ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
}

/** Heavy rain or worse in 24 h — or a 48-h total that heavy — is an early warning. */
export function isEarlyWarning(z: Pick<ZoneRainForecast, "level" | "next48Mm">): boolean {
  return ORDER.indexOf(z.level) >= ORDER.indexOf("heavy") || z.next48Mm >= 115.6;
}

/**
 * Sums an hourly series that starts at the current hour. The 24-h category
 * uses the wettest of the two days so rain arriving tomorrow still counts.
 */
export function summarizeHourly(times: string[], mm: (number | null)[]): Omit<ZoneRainForecast, "zoneId" | "zoneName"> {
  const v = mm.map((x) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0));
  const sum = (from: number, to: number) => v.slice(from, to).reduce((a, b) => a + b, 0);
  const next24 = sum(0, 24);
  const day2 = sum(24, 48);
  let peak = 0;
  let peakAt: string | null = null;
  v.slice(0, 48).forEach((x, i) => {
    if (x > peak) {
      peak = x;
      peakAt = times[i] ?? null;
    }
  });
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    next24Mm: round(next24),
    next48Mm: round(next24 + day2),
    peakMmPerHour: round(peak),
    peakAt,
    level: rainLevel(Math.max(next24, day2)),
  };
}

type OpenMeteoLocation = { hourly?: { time?: string[]; precipitation?: (number | null)[] } };

/** One request for all zone centres; throws on failure. */
export async function fetchRainForecast(
  zones: { id: string; name: string; center_latitude: number; center_longitude: number }[],
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
): Promise<RainForecast> {
  if (zones.length === 0) return { at: now.toISOString(), ok: true, source: FORECAST_SOURCE, zones: [] };
  const params = new URLSearchParams({
    latitude: zones.map((z) => z.center_latitude.toFixed(4)).join(","),
    longitude: zones.map((z) => z.center_longitude.toFixed(4)).join(","),
    hourly: "precipitation",
    forecast_hours: "48",
    timezone: "Asia/Kathmandu",
  });
  const res = await fetchImpl(`${API}?${params}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
  const body = (await res.json()) as OpenMeteoLocation | OpenMeteoLocation[];
  const locations = Array.isArray(body) ? body : [body];
  return {
    at: now.toISOString(),
    ok: true,
    source: FORECAST_SOURCE,
    zones: zones.map((z, i) => ({
      zoneId: z.id,
      zoneName: z.name,
      ...summarizeHourly(locations[i]?.hourly?.time ?? [], locations[i]?.hourly?.precipitation ?? []),
    })),
  };
}

// ---------------------------------------------------------------------------
// River-flow forecast: GloFAS (Copernicus Global Flood Awareness System),
// free through Open-Meteo's flood API. Daily river discharge (m³/s) on a
// ~5 km grid, 7 days ahead. It is a model forecast, not a measurement: the
// app shows it as an outlook beside the DHM gauges and never raises alerts
// from it on its own.
// ---------------------------------------------------------------------------

export type FlowTrend = "falling" | "steady" | "rising" | "rising_fast";

export type StationFlowForecast = {
  stationId: string;
  stationName: string;
  /** Today's modelled discharge, m³/s. */
  todayM3s: number;
  /** Highest discharge in the next 7 days and its date (YYYY-MM-DD). */
  peakM3s: number;
  peakDate: string | null;
  trend: FlowTrend;
  /** The coming peak is higher than any day in the past ~3 months. */
  highest90d: boolean;
  days: { date: string; m3s: number }[];
};

export type RiverForecast = {
  at: string;
  ok: boolean;
  source: string;
  stations: StationFlowForecast[];
  error?: string;
};

export const RIVER_FORECAST_SOURCE = "GloFAS river-flow forecast (Copernicus, via Open-Meteo)";
/** GloFAS runs once a day; refreshing every 3 h picks the new run up promptly. */
export const RIVER_FORECAST_MAX_AGE_MS = 3 * 60 * 60_000;
const FLOOD_API = "https://flood-api.open-meteo.com/v1/flood";
const PAST_DAYS = 92;
const AHEAD_DAYS = 7;

/**
 * Turns one daily discharge series (past ~3 months + 7 days ahead) into an
 * outlook. Returns null when there is no usable value for today.
 */
export function summarizeFlow(
  times: string[],
  values: (number | null)[],
  today: string,
): Omit<StationFlowForecast, "stationId" | "stationName"> | null {
  let idx = times.indexOf(today);
  if (idx < 0) idx = times.findIndex((d) => d >= today);
  if (idx < 0) return null;
  const at = (i: number) => (typeof values[i] === "number" && Number.isFinite(values[i]) ? Math.max(0, values[i] as number) : null);
  const now = at(idx);
  if (now === null) return null;

  const days: { date: string; m3s: number }[] = [];
  for (let i = idx; i < Math.min(times.length, idx + AHEAD_DAYS); i++) {
    const v = at(i);
    if (v !== null) days.push({ date: times[i], m3s: v });
  }
  const peak = days.reduce((best, d) => (d.m3s > best.m3s ? d : best), days[0]);
  const low = Math.min(...days.map((d) => d.m3s));
  const past = times
    .slice(Math.max(0, idx - PAST_DAYS), idx)
    .map((_, k) => at(Math.max(0, idx - PAST_DAYS) + k))
    .filter((v): v is number => v !== null);

  const base = Math.max(now, 0.1);
  let trend: FlowTrend = "steady";
  if (peak.m3s / base >= 1.5) trend = "rising_fast";
  else if (peak.m3s / base >= 1.15) trend = "rising";
  else if (low / base <= 0.85) trend = "falling";

  const round = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
  return {
    todayM3s: round(now),
    peakM3s: round(peak.m3s),
    peakDate: peak.m3s > now ? peak.date : null,
    trend,
    highest90d: past.length >= 30 && peak.m3s > Math.max(...past),
    days: days.map((d) => ({ date: d.date, m3s: round(d.m3s) })),
  };
}

/** A fast rise, or a rise to the highest flow in months: worth showing prominently. */
export function isFlowWarning(f: Pick<StationFlowForecast, "trend" | "highest90d">): boolean {
  return f.trend === "rising_fast" || (f.trend === "rising" && f.highest90d);
}

type FloodApiLocation = { daily?: { time?: string[]; river_discharge?: (number | null)[] } };

/** One request for all river gauges; throws on failure. */
export async function fetchRiverForecast(
  stations: { id: string; name: string; latitude: number; longitude: number }[],
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
): Promise<RiverForecast> {
  const result: RiverForecast = { at: now.toISOString(), ok: true, source: RIVER_FORECAST_SOURCE, stations: [] };
  if (stations.length === 0) return result;
  const params = new URLSearchParams({
    latitude: stations.map((s) => s.latitude.toFixed(4)).join(","),
    longitude: stations.map((s) => s.longitude.toFixed(4)).join(","),
    daily: "river_discharge",
    past_days: String(PAST_DAYS),
    forecast_days: String(AHEAD_DAYS),
  });
  const res = await fetchImpl(`${FLOOD_API}?${params}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Open-Meteo flood API responded ${res.status}`);
  const body = (await res.json()) as FloodApiLocation | FloodApiLocation[];
  const locations = Array.isArray(body) ? body : [body];
  // GloFAS days are UTC dates.
  const today = now.toISOString().slice(0, 10);
  stations.forEach((s, i) => {
    const summary = summarizeFlow(locations[i]?.daily?.time ?? [], locations[i]?.daily?.river_discharge ?? [], today);
    if (summary) result.stations.push({ stationId: s.id, stationName: s.name, ...summary });
  });
  return result;
}
