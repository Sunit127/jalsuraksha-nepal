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
