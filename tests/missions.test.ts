import { beforeAll, describe, expect, it, vi } from "vitest";
import { createMissionKey, readMissionKey } from "@/lib/services/mission-key";
import { missionEndedText, missionText } from "@/lib/utilities/mission-text";

vi.mock("server-only", () => ({}));

const USER = "8d0f3a52-6a0e-4a55-9d0b-0d6f2f0f7f11";
const NOW = 1_800_000_000_000;

describe("mission key", () => {
  beforeAll(() => vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret"));
  it("names the person it was made for, for 30 days", () => {
    const key = createMissionKey(USER, NOW);
    expect(readMissionKey(key, NOW + 29 * 86_400_000)).toBe(USER);
    expect(readMissionKey(key, NOW + 31 * 86_400_000)).toBeNull();
  });
  it("cannot be changed to another person or a later date", () => {
    const [, expires, signature] = createMissionKey(USER, NOW).split(".");
    expect(readMissionKey(`${USER.replace("8", "9")}.${expires}.${signature}`, NOW)).toBeNull();
    expect(readMissionKey(`${USER}.${Number(expires) + 1}.${signature}`, NOW)).toBeNull();
    for (const bad of ["", "a.b", `${USER}.${expires}.`, `${USER}.${expires}.${signature}.x`]) expect(readMissionKey(bad, NOW)).toBeNull();
  });
});

describe("missionText", () => {
  it("says what the crew needs before opening the app", () => {
    const text = missionText({ reference_code: "SOS-NEP-1001", people_count: 3, location_name: "Bharatpur-2", injured: true });
    expect(text.title).toContain("SOS-NEP-1001");
    expect(text.body).toMatch(/^3 people · injured · Bharatpur-2\. /);
    expect(missionText({ reference_code: "x", people_count: 1, location_name: null, injured: false }).body).toMatch(/^1 person\. /);
  });
});

describe("missionEndedText", () => {
  const body = (actor_role: string, to_status: string) => missionEndedText("SOS-NEP-1001", { actor_role, to_status })?.body;
  it("says why the crew can stand down", () => {
    expect(body("citizen", "cancelled")).toContain("safe");
    expect(body("operator", "assigned")).toContain("Another team");
    expect(body("operator", "resolved")).toContain("control centre");
  });
  it("is silent when the crew ended the mission itself", () => {
    expect(body("rescue", "resolved")).toBeUndefined();
    expect(body("rescue", "acknowledged")).toBeUndefined();
  });
});
