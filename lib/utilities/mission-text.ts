/** Shown on the lock screen, so no phone number, name or exact position. */
export function missionText(sos: { reference_code: string; people_count: number; location_name: string | null; injured: boolean }) {
  const facts = [
    `${sos.people_count} ${sos.people_count === 1 ? "person" : "people"}`,
    sos.injured ? "injured" : null,
    sos.location_name,
  ].filter(Boolean);
  return {
    title: `NEW MISSION · नयाँ उद्धार — ${sos.reference_code}`,
    body: `${facts.join(" · ")}. Open the app to accept. एप खोलेर स्वीकार गर्नुहोस्।`,
  };
}

/** The history entry written together with the end of a mission. */
export type MissionEnd = { actor_role: string | null; to_status: string };

/** Why the crew must stand down; null when the crew ended the mission itself. */
export function missionEndedText(reference: string, end: MissionEnd) {
  if (end.actor_role === "rescue") return null;
  const why =
    end.to_status === "cancelled"
      ? "The person reports they are safe. उनी सुरक्षित छन्।"
      : end.to_status === "assigned"
        ? "Another team has taken over. अर्को टोली खटाइयो।"
        : "Closed by the control centre. नियन्त्रण कक्षले बन्द गर्‍यो।";
  return { title: `MISSION CANCELLED · उद्धार रद्द — ${reference}`, body: `${why} Your team can stand down.` };
}
