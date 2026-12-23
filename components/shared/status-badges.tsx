"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Eye,
  FlaskConical,
  Info,
  ShieldCheck,
} from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Badge } from "@/components/ui/badge";
import type { RiskCategory } from "@/lib/risk-engine/flood-risk";
import type {
  AlertSeverity,
  AssignmentStatus,
  HazardSeverity,
  PriorityLevel,
  SafetyStatus,
  SosStatus,
  TeamStatus,
} from "@/types/domain";
import { ASSIGNMENT_STATUS_LABEL } from "@/lib/utilities/status";

type Tone = "safe" | "watch" | "high" | "danger" | "info" | "secondary" | "solidDanger";

const RISK: Record<RiskCategory, { tone: Tone; Icon: typeof Info }> = {
  safe: { tone: "safe", Icon: ShieldCheck },
  watch: { tone: "watch", Icon: Eye },
  high: { tone: "high", Icon: AlertTriangle },
  danger: { tone: "danger", Icon: AlertOctagon },
};

export function RiskBadge({ category, className }: { category: RiskCategory; className?: string }) {
  const { t } = useI18n();
  const r = RISK[category];
  return (
    <Badge variant={r.tone} className={className}>
      <r.Icon aria-hidden />
      {t(`common.risk.${category}`)}
    </Badge>
  );
}

const ALERT: Record<AlertSeverity, { tone: Tone; Icon: typeof Info }> = {
  info: { tone: "info", Icon: Info },
  watch: { tone: "watch", Icon: Eye },
  high: { tone: "high", Icon: AlertTriangle },
  danger: { tone: "danger", Icon: AlertOctagon },
};

export function AlertSeverityBadge({
  severity,
  className,
}: {
  severity: AlertSeverity;
  className?: string;
}) {
  const { t } = useI18n();
  const a = ALERT[severity];
  return (
    <Badge variant={a.tone} className={className}>
      <a.Icon aria-hidden />
      {t(`common.severity.${severity}`)}
    </Badge>
  );
}

const PRIORITY: Record<PriorityLevel, { tone: Tone }> = {
  critical: { tone: "solidDanger" },
  high: { tone: "high" },
  moderate: { tone: "watch" },
  low: { tone: "info" },
};

export function PriorityBadge({
  level,
  overridden,
  className,
}: {
  level: PriorityLevel;
  overridden?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const p = PRIORITY[level];
  return (
    <Badge
      variant={p.tone}
      className={className}
      title={overridden ? "Priority set by operator" : "Automated recommendation"}
    >
      {level === "critical" ? <AlertOctagon aria-hidden /> : <CircleDot aria-hidden />}
      {t(`common.priority.${level}`)}
      {overridden && <span className="font-medium normal-case">· op</span>}
    </Badge>
  );
}

export const PRIORITY_DOT: Record<PriorityLevel, string> = {
  critical: "bg-danger",
  high: "bg-high",
  moderate: "bg-watch",
  low: "bg-info",
};

const SOS_STATUS_TONE: Record<SosStatus, Tone> = {
  received: "danger",
  acknowledged: "high",
  assigned: "watch",
  accepted: "watch",
  en_route: "info",
  arrived: "info",
  in_progress: "info",
  resolved: "safe",
  cancelled: "secondary",
};

export function SosStatusBadge({ status, className }: { status: SosStatus; className?: string }) {
  const { t } = useI18n();
  return (
    <Badge variant={SOS_STATUS_TONE[status]} className={className}>
      {status === "resolved" ? <CheckCircle2 aria-hidden /> : <CircleDot aria-hidden />}
      {t(`common.sosStatus.${status}`)}
    </Badge>
  );
}

export function AssignmentStatusBadge({
  status,
  className,
}: {
  status: AssignmentStatus;
  className?: string;
}) {
  const tone: Tone =
    status === "completed" ? "safe" : status === "cancelled" ? "secondary" : status === "assigned" ? "watch" : "info";
  return (
    <Badge variant={tone} className={className}>
      <CircleDot aria-hidden />
      {ASSIGNMENT_STATUS_LABEL[status]}
    </Badge>
  );
}

const TEAM: Record<TeamStatus, { tone: Tone; label: string }> = {
  available: { tone: "safe", label: "AVAILABLE" },
  assigned: { tone: "watch", label: "ASSIGNED" },
  busy: { tone: "high", label: "ON MISSION" },
  offline: { tone: "secondary", label: "OFFLINE" },
};

export function TeamStatusBadge({ status, className }: { status: TeamStatus; className?: string }) {
  return (
    <Badge variant={TEAM[status].tone} className={className}>
      <CircleDot aria-hidden />
      {TEAM[status].label}
    </Badge>
  );
}

const HAZARD_SEV: Record<HazardSeverity, { tone: Tone }> = {
  low: { tone: "info" },
  medium: { tone: "watch" },
  high: { tone: "high" },
  critical: { tone: "solidDanger" },
};

export function HazardSeverityBadge({
  severity,
  className,
}: {
  severity: HazardSeverity;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <Badge variant={HAZARD_SEV[severity].tone} className={className}>
      <AlertTriangle aria-hidden />
      {t(`common.hazardSeverity.${severity}`)}
    </Badge>
  );
}

const SAFETY: Record<SafetyStatus, { tone: Tone }> = {
  unknown: { tone: "secondary" },
  safe: { tone: "safe" },
  evacuated: { tone: "info" },
  need_help: { tone: "solidDanger" },
};

export function SafetyStatusBadge({ status, className }: { status: SafetyStatus; className?: string }) {
  const { t } = useI18n();
  return (
    <Badge variant={SAFETY[status].tone} className={className}>
      <CircleDot aria-hidden />
      {t(`common.safety.${status}`)}
    </Badge>
  );
}

export function DemoBadge({ className, label }: { className?: string; label?: string }) {
  const { t } = useI18n();
  return (
    <Badge variant="demo" className={className} title={t("common.simulation.demoTitle")}>
      <FlaskConical aria-hidden />
      {label ?? t("common.simulation.demoData")}
    </Badge>
  );
}
