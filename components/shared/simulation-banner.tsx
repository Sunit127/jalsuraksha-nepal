"use client";

import { FlaskConical } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";

/**
 * Shown on every citizen and staff screen while the system runs the demo
 * scenario instead of live DHM readings, so nobody mistakes it for reality.
 */
export function SimulationBanner({ staff = false }: { staff?: boolean }) {
  const { t } = useI18n();
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-high-strong px-4 py-1.5 text-center text-xs font-semibold text-white">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      <span>
        {t("common.simulation.banner")}
        {staff ? t("common.simulation.staff") : t("common.simulation.citizen")}
      </span>
    </div>
  );
}
