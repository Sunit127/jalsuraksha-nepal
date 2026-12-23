"use client";

import { Info } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import type { FloodRiskResult, RiskFactor } from "@/lib/risk-engine/flood-risk";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/** A factor's observed input in the reader's language (English fallback). */
export function factorDetail(f: RiskFactor, t: TFunction): string {
  const m = f.detailMessage;
  if (!m) return f.detail;
  const { source, ...vars } = m.vars;
  if (typeof vars.state === "string") vars.state = t(`risk.detail.${vars.state}` as MessageKey);
  const text = t(`risk.detail.${m.key}` as MessageKey, vars);
  return source ? `${text} · ${source}` : text;
}

/** "Why is this area high risk?" — every factor and its contribution. */
export function RiskExplanation({ risk, className }: { risk: FloodRiskResult; className?: string }) {
  const { t, num } = useI18n();
  const factors = [...risk.factors].sort((a, b) => b.contribution - a.contribution);
  return (
    <div className={cn("grid gap-3", className)}>
      <ul className="grid gap-2">
        {factors.map((f) => (
          <li key={f.key} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{t(`risk.factor.${f.key}`)}</span>
              <span className={cn("font-semibold tabular", f.contribution === 0 && "text-muted-foreground")}>
                +{num(f.contribution)}
                <span className="font-normal text-muted-foreground"> / {num(Math.round(f.weight))}</span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full bg-primary/80"
                style={{ width: `${Math.round(f.normalized * 100)}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">{factorDetail(f, t)}</p>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t pt-2 text-sm">
        <span className="font-semibold">{t("risk.score")}</span>
        <span className="text-lg font-bold tabular">{num(risk.score)}</span>
      </div>
      <p className="flex gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t("risk.method")}
      </p>
    </div>
  );
}
