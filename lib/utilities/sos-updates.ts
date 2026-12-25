/**
 * What the person who sent an SOS is told about their rescue. One rule for the
 * tracking page, push notifications and the iPhone app's background check, so
 * they always say the same thing.
 */
import { haversineMeters } from "@/lib/utilities/geo";
import type { AssignmentStatus, LatLng, SosStatus } from "@/types/domain";

export type SosStep =
  | "received"
  | "acknowledged"
  | "assigned"
  | "accepted"
  | "en_route"
  | "nearby"
  | "arrived"
  | "in_progress"
  | "reassigning"
  | "resolved"
  | "cancelled";

/** "Almost there" from this distance (straight line). */
export const NEARBY_M = 500;
/** An older team position says nothing about where the team is now. */
export const TEAM_POSITION_MAX_AGE_MS = 30 * 60_000;

export type SosState = {
  status: SosStatus;
  /** The newest assignment, also when it was cancelled. */
  assignment: { status: AssignmentStatus; assigned_at: string; en_route_at: string | null } | null;
  team: string | null;
  position: { distanceM: number; updatedAt: string } | null;
};

export function sosStep({ status, assignment, position }: SosState, now = Date.now()): SosStep {
  // The team cancelled and no other team has been chosen yet.
  if ((status === "received" || status === "acknowledged") && assignment?.status === "cancelled") return "reassigning";
  if (status === "en_route" && position && position.distanceM <= NEARBY_M && now - Date.parse(position.updatedAt) <= TEAM_POSITION_MAX_AGE_MS) {
    // A position from before this trip does not count.
    if (!assignment?.en_route_at || Date.parse(position.updatedAt) >= Date.parse(assignment.en_route_at)) return "nearby";
  }
  return status;
}

/** Changes whenever there is something new to tell, also when another team takes over. */
export function sosUpdateKey(state: SosState, now = Date.now()): string {
  return `${state.assignment?.assigned_at ?? "-"}:${sosStep(state, now)}`;
}

/** True when this position brings the team within reach for the first time on this trip. */
export function becameNearby(before: { position: LatLng; updatedAt: string } | null, after: LatLng, sos: LatLng, enRouteAt: string | null): boolean {
  if (haversineMeters(after, sos) > NEARBY_M) return false;
  if (!before || (enRouteAt && Date.parse(before.updatedAt) < Date.parse(enRouteAt))) return true;
  return haversineMeters(before.position, sos) > NEARBY_M;
}

/** Lock-screen texts. The server does not know the phone's language, so both. */
const TEXT: Partial<Record<SosStep, { title: string; body: string }>> = {
  acknowledged: {
    title: "Control centre has your SOS · नियन्त्रण कक्षले तपाईंको SOS पायो",
    body: "They are choosing a rescue team. उद्धार टोली छानिँदैछ।",
  },
  assigned: {
    title: "Rescue team {team} assigned · उद्धार टोली {team} खटाइयो",
    body: "Waiting for the team to confirm. Tap for details. टोलीले पुष्टि गर्न बाँकी छ।",
  },
  accepted: {
    title: "Team {team} accepted and is preparing · टोली {team} तयारी गर्दैछ",
    body: "You will be told when they leave. टोली हिँडेपछि जानकारी आउनेछ।",
  },
  en_route: {
    title: "Team {team} is on the way · टोली {team} आउँदैछ",
    body: "Stay where you are. Tap to see the team on the map. जहाँ हुनुहुन्छ त्यहीँ बस्नुहोस्।",
  },
  nearby: {
    title: "Team {team} is almost there · टोली {team} नजिकै आइपुग्यो",
    body: "Make yourself visible: cloth, torch or phone light. आफू देखिने बनाउनुहोस्।",
  },
  arrived: {
    title: "Team {team} has arrived · टोली {team} आइपुग्यो",
    body: "Follow the team's instructions. टोलीको निर्देशन पालना गर्नुहोस्।",
  },
  in_progress: {
    title: "Rescue in progress · उद्धार भइरहेको छ",
    body: "Team {team} is with you. Follow their instructions. टोलीको निर्देशन पालना गर्नुहोस्।",
  },
  reassigning: {
    title: "Team {team} cannot come · टोली {team} आउन सकेन",
    body: "Your SOS is still open. The control centre is choosing another team. अर्को टोली छानिँदैछ।",
  },
  resolved: {
    title: "Rescue completed · उद्धार सम्पन्न भयो",
    body: "Your SOS is closed. Still need help? Call 100 or send a new SOS. थप मद्दत चाहिए १०० मा फोन गर्नुहोस्।",
  },
};

/** The notification for a step, or null when there is nothing to announce. */
export function sosUpdateText(step: SosStep, team: string | null): { title: string; body: string } | null {
  const text = TEXT[step];
  if (!text) return null;
  const fill = (s: string) => s.replaceAll("{team}", team ?? "").replace(/ {2,}/g, " ");
  return { title: fill(text.title), body: fill(text.body) };
}
