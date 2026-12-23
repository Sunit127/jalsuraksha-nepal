"use client";

import { AlertCard } from "@/components/alerts/alert-card";
import { useCitizenData } from "@/components/shared/citizen-data";
import { PushAlertsToggle } from "@/components/alerts/push-alerts-toggle";
import { useI18n } from "@/components/i18n/i18n-provider";

export default function AlertsPage() {
  const { alerts } = useCitizenData();
  const { t } = useI18n();
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-bold">{t("alerts.title")}</h1>
      <PushAlertsToggle variant="inline" />
      {alerts.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("alerts.none")}
        </p>
      ) : (
        alerts.map((a) => <AlertCard key={a.id} alert={a} />)
      )}
    </div>
  );
}
