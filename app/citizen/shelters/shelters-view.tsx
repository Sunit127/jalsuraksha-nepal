"use client";

import { ShelterCard } from "@/components/shelter/shelter-card";
import { useCitizenData } from "@/components/shared/citizen-data";
import { LocationChip } from "@/components/shared/location-chip";
import { useI18n } from "@/components/i18n/i18n-provider";

export default function SheltersPage() {
  const { nearestShelters } = useCitizenData();
  const { t } = useI18n();
  return (
    <div className="grid gap-3">
      <div>
        <h1 className="text-xl font-bold">{t("places.shelters.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("places.shelters.subtitle")}</p>
      </div>
      <LocationChip />
      {nearestShelters.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("places.shelters.none")}
        </p>
      ) : (
        nearestShelters.map((s) => <ShelterCard key={s.id} shelter={s} distanceM={s.distanceM} />)
      )}
    </div>
  );
}
