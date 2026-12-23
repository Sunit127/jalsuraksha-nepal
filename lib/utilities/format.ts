import type { HazardType } from "@/types/domain";

const NE_DIGITS = "०१२३४५६७८९";
const ne = (n: number) => String(n).replace(/[0-9]/g, (d) => NE_DIGITS[Number(d)]);

export function timeAgo(value: string | Date | null | undefined, now: Date = new Date(), locale: "en" | "ne" = "en"): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "—";
  const np = locale === "ne";
  if (seconds < 0) {
    const ahead = -seconds;
    if (ahead < 3600) {
      const m = Math.max(1, Math.round(ahead / 60));
      return np ? `${ne(m)} मिनेटमा` : `in ${m} min`;
    }
    if (ahead < 86400) {
      const h = Math.round(ahead / 3600);
      return np ? `${ne(h)} घण्टामा` : `in ${h} h`;
    }
    const d = Math.round(ahead / 86400);
    return np ? `${ne(d)} दिनमा` : `in ${d} d`;
  }
  if (seconds < 45) return np ? "भर्खरै" : "just now";
  if (seconds < 3600) {
    const m = Math.max(1, Math.round(seconds / 60));
    return np ? `${ne(m)} मिनेट अघि` : `${m} min ago`;
  }
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    return np ? `${ne(h)} घण्टा अघि` : `${h} hour${h === 1 ? "" : "s"} ago`;
  }
  const d = Math.floor(seconds / 86400);
  return np ? `${ne(d)} दिन अघि` : `${d} day${d === 1 ? "" : "s"} ago`;
}

export function formatClock(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kathmandu",
  });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kathmandu",
  });
}

export const HAZARD_TYPE_LABEL: Record<HazardType, string> = {
  flooded_road: "Flooded road",
  landslide: "Landslide",
  blocked_bridge: "Blocked bridge",
  waterlogging: "Waterlogging",
  damaged_infrastructure: "Damaged infrastructure",
  stranded_people: "Stranded people",
  other: "Other hazard",
};

/** Display phone numbers as "+977 98XX-XXXXXX". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const m = phone.match(/^\+?977(\d{3})(\d{7})$/);
  if (m) return `+977 ${m[1]}-${m[2]}`;
  return phone;
}

