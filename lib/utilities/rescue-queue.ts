import { haversineMeters } from "@/lib/utilities/geo";
import type { LatLng, PriorityLevel } from "@/types/domain";

const RANK: Record<PriorityLevel, number> = { critical: 0, high: 1, moderate: 2, low: 3 };

type QueueItem = {
  latitude: number;
  longitude: number;
  effective_priority: PriorityLevel | null;
  created_at: string;
};

/** Most urgent first; within a priority the nearest to the team, then the longest waiting. */
export function sortRescueQueue<T extends QueueItem>(items: T[], from: LatLng | null): (T & { distanceM: number | null })[] {
  return items
    .map((s) => ({ ...s, distanceM: from ? haversineMeters(from, { lat: s.latitude, lng: s.longitude }) : null }))
    .sort(
      (a, b) =>
        RANK[a.effective_priority ?? "low"] - RANK[b.effective_priority ?? "low"] ||
        (a.distanceM ?? 0) - (b.distanceM ?? 0) ||
        a.created_at.localeCompare(b.created_at),
    );
}
