import { describe, expect, it } from "vitest";
import { pickLocale } from "@/lib/i18n/config";
import { en } from "@/lib/i18n/messages/en";
import { ne } from "@/lib/i18n/messages/ne";
import { createT, localizeDigits } from "@/lib/i18n/translate";
import { translateValidation } from "@/lib/i18n/validation";
import { otpErrorMessage } from "@/lib/auth/otp-errors";
import { timeAgo } from "@/lib/utilities/format";

function leaves(node: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(path, v);
    else for (const [p, s] of leaves(v, path)) out.set(p, s);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("Nepali dictionary", () => {
  const enLeaves = leaves(en);
  const neLeaves = leaves(ne);

  it("has exactly the same keys as English", () => {
    expect([...neLeaves.keys()].sort()).toEqual([...enLeaves.keys()].sort());
  });

  it("keeps every {placeholder} of the English text", () => {
    for (const [key, text] of enLeaves) {
      expect(placeholders(neLeaves.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });

  it("has no empty strings", () => {
    for (const [key, text] of neLeaves) expect(text.trim().length, key).toBeGreaterThan(0);
  });
});

describe("createT", () => {
  it("fills placeholders and writes numbers in Devanagari for Nepali", () => {
    expect(createT("en")("places.map.spaces", { count: 12 })).toBe("12 spaces");
    expect(createT("ne")("places.map.spaces", { count: 12 })).toBe("१२ ठाउँ");
  });

  it("leaves non-numeric values (names, codes) untouched", () => {
    expect(createT("ne")("places.map.team", { team: "R-2" })).toBe("टोली R-2");
  });

  it("localizes digits only for Nepali", () => {
    expect(localizeDigits("10:45", "ne")).toBe("१०:४५");
    expect(localizeDigits("10:45", "en")).toBe("10:45");
  });
});

describe("pickLocale", () => {
  it("prefers the saved cookie", () => {
    expect(pickLocale("ne", "en-US,en")).toBe("ne");
    expect(pickLocale("en", "ne-NP")).toBe("en");
  });
  it("falls back to the browser language, then English", () => {
    expect(pickLocale(null, "ne-NP,ne;q=0.9,en;q=0.5")).toBe("ne");
    expect(pickLocale("xx", "fr-FR")).toBe("en");
    expect(pickLocale(undefined, undefined)).toBe("en");
  });
});

describe("translateValidation", () => {
  it("translates known validation and sign-in errors", () => {
    const msg = otpErrorMessage({ status: 400, message: "Token has expired or is invalid" }, "verify", false);
    expect(translateValidation(msg, "en")).toBe(msg);
    expect(translateValidation(msg, "ne")).not.toBe(msg);
    expect(translateValidation(msg, "ne")).toMatch(/[\u0900-\u097F]/);
  });
  it("returns unknown messages unchanged", () => {
    expect(translateValidation("Something unexpected", "ne")).toBe("Something unexpected");
    expect(translateValidation(undefined, "ne")).toBeUndefined();
  });
});

describe("timeAgo in Nepali", () => {
  const now = new Date("2026-10-01T06:00:00Z");
  it("uses Nepali words and digits", () => {
    expect(timeAgo("2026-10-01T05:59:50Z", now, "ne")).toBe("भर्खरै");
    expect(timeAgo("2026-10-01T05:55:00Z", now, "ne")).toBe("५ मिनेट अघि");
    expect(timeAgo("2026-10-01T05:55:00Z", now)).toBe("5 min ago");
  });
});
