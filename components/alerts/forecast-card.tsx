"use client";

import { CloudRain, TrendingDown, TrendingUp, Waves } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { useCitizenData } from "@/components/shared/citizen-data";
import {
  FORECAST_SOURCE,
  RIVER_FORECAST_SOURCE,
  isEarlyWarning,
  isFlowWarning,
  type StationFlowForecast,
  type ZoneRainForecast,
} from "@/lib/hydromet/forecast";
import type { LiveRiskZone } from "@/lib/hydromet/live";
import { cn } from "@/lib/utils";

/** Forecasts older than this are not shown (the sync refreshes them hourly / 3-hourly). */
const STALE_MS = 24 * 60 * 60_000;

/**
 * Outlook for the user's area: Open-Meteo rain for the next 24–48 h and the
 * GloFAS river-flow forecast at the zone's DHM gauge. Clearly labelled as a
 * model forecast; hidden in simulation mode and when no fresh forecast exists.
 */
export function ForecastCard({ zone }: { zone: LiveRiskZone }) {
  const { t, locale, timeAgo, num } = useI18n();
  const { rainForecast, riverForecast, dataMode, lastSync } = useCitizenData();
  if (dataMode !== "live") return null;

  // Measured against the last data fetch, so a phone offline for days hides an old forecast.
  const ref = lastSync ? new Date(lastSync).getTime() : Number.NaN;
  const fresh = (at?: string) => Boolean(at) && !(ref - new Date(at!).getTime() >= STALE_MS);
  const rain: ZoneRainForecast | undefined = fresh(rainForecast?.at)
    ? rainForecast?.zones.find((z) => z.zoneId === zone.id)
    : undefined;
  const stationId = zone.reading.river?.stationId;
  const river: StationFlowForecast | undefined =
    stationId && fresh(riverForecast?.at) ? riverForecast?.stations.find((s) => s.stationId === stationId) : undefined;
  if (!rain && !river) return null;

  const warn = (rain && isEarlyWarning(rain)) || (river && isFlowWarning(river));
  const dateFmt = new Intl.DateTimeFormat(locale === "ne" ? "ne-NP" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const timeFmt = new Intl.DateTimeFormat(locale === "ne" ? "ne-NP" : "en-GB", { weekday: "short", hour: "numeric", timeZone: "Asia/Kathmandu" });
  const sources = [rain ? FORECAST_SOURCE : null, river ? RIVER_FORECAST_SOURCE : null].filter(Boolean).join(" · ");
  const updatedAt = [rain ? rainForecast?.at : null, river ? riverForecast?.at : null].filter(Boolean).sort()[0];

  return (
    <section
      className={cn("grid gap-3 rounded-2xl border p-4", warn ? "border-high/60 bg-high-soft" : "bg-card")}
      aria-labelledby="forecast-title"
      data-testid="forecast-card"
    >
      <div>
        <h2 id="forecast-title" className="text-sm font-semibold">{t("risk.forecast.title")}</h2>
        <p className="text-xs text-muted-foreground">{t("risk.forecast.note")}</p>
      </div>

      {rain && (
        <div className="flex items-start gap-3">
          <CloudRain className="mt-0.5 size-5 shrink-0 text-info-ink" aria-hidden />
          <div className="text-sm">
            <p className="text-xs text-muted-foreground">{t("risk.forecast.rain")}</p>
            <p className="font-semibold">
              {t(`risk.forecast.rainLevel.${rain.level}`)} · {num(rain.next24Mm)} {locale === "ne" ? "मि.मि." : "mm"}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("risk.forecast.rain48", { mm: rain.next48Mm })}
              {rain.peakAt && rain.peakMmPerHour > 0
                ? ` · ${t("risk.forecast.rainPeak", { time: timeFmt.format(new Date(`${rain.peakAt}:00+05:45`)) })}`
                : ""}
            </p>
          </div>
        </div>
      )}

      {river && (
        <div className="flex items-start gap-3">
          {river.trend === "falling" ? (
            <TrendingDown className="mt-0.5 size-5 shrink-0 text-safe-ink" aria-hidden />
          ) : river.trend === "steady" ? (
            <Waves className="mt-0.5 size-5 shrink-0 text-info-ink" aria-hidden />
          ) : (
            <TrendingUp className="mt-0.5 size-5 shrink-0 text-high-ink" aria-hidden />
          )}
          <div className="text-sm">
            <p className="text-xs text-muted-foreground">{t("risk.forecast.river", { river: river.stationName })}</p>
            <p className="font-semibold">{t(`risk.forecast.trend.${river.trend}`)}</p>
            {river.peakDate && (
              <p className="text-xs text-muted-foreground">
                {t("risk.forecast.peak", {
                  date: dateFmt.format(new Date(`${river.peakDate}T00:00:00Z`)),
                  flow: river.peakM3s,
                  now: river.todayM3s,
                })}
              </p>
            )}
            {river.highest90d && river.trend !== "falling" && (
              <p className="text-xs font-semibold text-high-ink">{t("risk.forecast.highest")}</p>
            )}
          </div>
        </div>
      )}

      {warn && <p className="text-sm font-semibold">{t("risk.forecast.warning")}</p>}
      <p className="text-[11px] text-muted-foreground">
        {updatedAt ? `${t("risk.forecast.updated", { ago: timeAgo(updatedAt) })} · ` : ""}
        {t("risk.forecast.sources", { sources })}
      </p>
    </section>
  );
}
