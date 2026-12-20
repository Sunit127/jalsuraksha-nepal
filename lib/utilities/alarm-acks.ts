import type { AlertSeverity } from "@/types/domain";

/**
 * Which alerts this device has already acknowledged, and at what severity.
 * An alert rings again when it escalates (e.g. a river gauge goes from
 * WARNING to DANGER on the same alert row), but not when it calms down.
 */
export const SEVERITY_RANK: Record<AlertSeverity, number> = { info: 0, watch: 1, high: 2, danger: 3 };

export type AlarmAcks = Record<string, number>;

const KEY_V2 = "js:alert-alarm:v2";
const KEY_V1 = "js:alert-alarm:v1";
const MAX_ENTRIES = 200;

export function severityRank(severity: string): number {
  return SEVERITY_RANK[severity as AlertSeverity] ?? 0;
}

/** True when the alert is new to this device or more severe than when it was closed. */
export function needsAlarm(alert: { id: string; severity: string }, acks: AlarmAcks): boolean {
  const acked = acks[alert.id];
  return acked === undefined || severityRank(alert.severity) > acked;
}

export function ackAlert(acks: AlarmAcks, alert: { id: string; severity: string }): AlarmAcks {
  const next: AlarmAcks = { ...acks, [alert.id]: Math.max(acks[alert.id] ?? -1, severityRank(alert.severity)) };
  const ids = Object.keys(next);
  // Keep the newest entries (insertion order) so storage stays small.
  if (ids.length > MAX_ENTRIES) for (const id of ids.slice(0, ids.length - MAX_ENTRIES)) delete next[id];
  return next;
}

/**
 * Parses stored acks. The v1 format was a plain id list without severities:
 * treat those as closed at the highest level so an upgrade rings nothing.
 */
export function parseAcks(v2: string | null, v1: string | null): AlarmAcks | null {
  try {
    if (v2) {
      const parsed = JSON.parse(v2) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const out: AlarmAcks = {};
        for (const [id, rank] of Object.entries(parsed)) if (typeof rank === "number") out[id] = rank;
        return out;
      }
    }
    if (v1) {
      const ids = JSON.parse(v1) as unknown;
      if (Array.isArray(ids)) return Object.fromEntries(ids.filter((x) => typeof x === "string").map((id) => [id, SEVERITY_RANK.danger]));
    }
  } catch {
    // Corrupt storage: start over (treated as a first visit).
  }
  return null;
}

/** `null` = this device has never stored acks (first visit). */
export function readAcks(): AlarmAcks | null {
  try {
    return parseAcks(localStorage.getItem(KEY_V2), localStorage.getItem(KEY_V1));
  } catch {
    return {};
  }
}

export function writeAcks(acks: AlarmAcks) {
  try {
    localStorage.setItem(KEY_V2, JSON.stringify(acks));
    localStorage.removeItem(KEY_V1);
  } catch {
    // Storage unavailable: acks last for this visit only.
  }
}

/** Shared between every alarm on the page (citizen shell, sign-in page, …). */
const ACK_EVENT = "js:alert-alarm:acked";

export function broadcastAcks(acks: AlarmAcks) {
  writeAcks(acks);
  window.dispatchEvent(new CustomEvent(ACK_EVENT, { detail: acks }));
}

export function onAcksChanged(listener: (acks: AlarmAcks) => void): () => void {
  const local = (e: Event) => listener((e as CustomEvent<AlarmAcks>).detail);
  // Another tab closed the alarm: stop ringing here too.
  const storage = (e: StorageEvent) => {
    if (e.key !== KEY_V2) return;
    const acks = parseAcks(e.newValue, null);
    if (acks) listener(acks);
  };
  window.addEventListener(ACK_EVENT, local);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(ACK_EVENT, local);
    window.removeEventListener("storage", storage);
  };
}
