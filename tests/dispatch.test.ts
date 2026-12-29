import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendMissionEndedPush, sendMissionPush } from "@/lib/services/missions";
import { sendSosUpdate } from "@/lib/services/sos-updates";
import { waitingForTeam, type IncidentLike } from "@/lib/utilities/ops-metrics";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/services/missions", () => ({ sendMissionPush: vi.fn(), sendMissionEndedPush: vi.fn() }));
vi.mock("@/lib/services/sos-updates", () => ({ sendSosUpdate: vi.fn() }));

describe("autoDispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("tells the sender and the crew, and the old crew only when a mission is passed on", async () => {
    const { autoDispatch } = await import("@/lib/services/dispatch");
    rpc.mockResolvedValue({ data: [{ sos_id: "new", reassigned: false }, { sos_id: "late", reassigned: true }], error: null });
    expect(await autoDispatch()).toBe(2);
    expect(vi.mocked(sendSosUpdate).mock.calls).toEqual([["new"], ["late"]]);
    expect(vi.mocked(sendMissionPush).mock.calls).toEqual([["new"], ["late"]]);
    expect(vi.mocked(sendMissionEndedPush).mock.calls).toEqual([["late"]]);
  });

  it("never throws, so a failure cannot affect the SOS itself", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { autoDispatch } = await import("@/lib/services/dispatch");
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await autoDispatch()).toBe(0);
    rpc.mockRejectedValue(new Error("network"));
    expect(await autoDispatch()).toBe(0);
  });

  it("stays quiet when the database does not have it yet", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    log.mockClear();
    const { autoDispatch } = await import("@/lib/services/dispatch");
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    expect(await autoDispatch()).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });

  it("does not repeat the regular check for every request", async () => {
    const { autoDispatchCheck } = await import("@/lib/services/dispatch");
    rpc.mockResolvedValue({ data: [], error: null });
    await autoDispatchCheck();
    await autoDispatchCheck();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("waitingForTeam", () => {
  const now = Date.parse("2026-12-29T08:00:00Z");
  const sos = (id: string, o: Partial<IncidentLike & { is_demo: boolean }> = {}) => ({
    id, status: "received" as const, effective_priority: "high" as const, created_at: "2026-12-29T07:50:00Z", resolved_at: null,
    people_count: 1, assigned_team_id: null, latitude: 27.7, longitude: 84.4, location_name: null, is_demo: false, ...o,
  });
  it("lists only real SOS that automation could not give a team", () => {
    const list = [sos("stuck"), sos("fresh", { created_at: "2026-12-29T07:59:30Z" }), sos("assigned", { status: "assigned" }), sos("closed", { status: "resolved" }), sos("demo", { is_demo: true })];
    expect(waitingForTeam(list, now).map((s) => s.id)).toEqual(["stuck"]);
  });
});
