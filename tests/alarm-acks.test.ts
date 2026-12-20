import { describe, expect, it } from "vitest";
import { ackAlert, needsAlarm, parseAcks, SEVERITY_RANK } from "@/lib/utilities/alarm-acks";

describe("needsAlarm", () => {
  it("rings for alerts this device has never closed", () => {
    expect(needsAlarm({ id: "a", severity: "watch" }, {})).toBe(true);
  });
  it("stays quiet once closed at the same severity", () => {
    const acks = ackAlert({}, { id: "a", severity: "high" });
    expect(needsAlarm({ id: "a", severity: "high" }, acks)).toBe(false);
  });
  it("rings again when the same alert escalates (WARNING → DANGER)", () => {
    const acks = ackAlert({}, { id: "a", severity: "high" });
    expect(needsAlarm({ id: "a", severity: "danger" }, acks)).toBe(true);
  });
  it("does not ring when an alert calms down", () => {
    const acks = ackAlert({}, { id: "a", severity: "danger" });
    expect(needsAlarm({ id: "a", severity: "high" }, acks)).toBe(false);
  });
});

describe("ackAlert", () => {
  it("keeps the highest severity closed", () => {
    let acks = ackAlert({}, { id: "a", severity: "danger" });
    acks = ackAlert(acks, { id: "a", severity: "watch" });
    expect(acks.a).toBe(SEVERITY_RANK.danger);
  });
  it("caps storage at the newest 200 alerts", () => {
    let acks = {};
    for (let i = 0; i < 250; i++) acks = ackAlert(acks, { id: `a${i}`, severity: "info" });
    expect(Object.keys(acks)).toHaveLength(200);
    expect(acks).toHaveProperty("a249");
    expect(acks).not.toHaveProperty("a0");
  });
});

describe("parseAcks", () => {
  it("is null on a first visit", () => {
    expect(parseAcks(null, null)).toBeNull();
  });
  it("reads the current format", () => {
    expect(parseAcks(JSON.stringify({ a: 2, b: "x" }), null)).toEqual({ a: 2 });
  });
  it("migrates the old id list as fully closed, so upgrading rings nothing", () => {
    const acks = parseAcks(null, JSON.stringify(["a", "b"]))!;
    expect(needsAlarm({ id: "a", severity: "danger" }, acks)).toBe(false);
    expect(needsAlarm({ id: "c", severity: "info" }, acks)).toBe(true);
  });
  it("treats corrupt storage as a first visit", () => {
    expect(parseAcks("{not json", null)).toBeNull();
  });
});
