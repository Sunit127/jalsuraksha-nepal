import { describe, expect, it } from "vitest";
import { makerGroup } from "@/lib/native/phone-setup";

describe("makerGroup", () => {
  it("groups phone brands that share a battery manager", () => {
    expect(makerGroup("Xiaomi")).toBe("xiaomi");
    expect(makerGroup("POCO")).toBe("xiaomi");
    expect(makerGroup("realme")).toBe("oppo");
    expect(makerGroup("OnePlus")).toBe("oppo");
    expect(makerGroup("vivo")).toBe("vivo");
    expect(makerGroup("HONOR")).toBe("huawei");
    expect(makerGroup("samsung")).toBe("samsung");
    expect(makerGroup("Google")).toBe("other");
    expect(makerGroup("")).toBe("other");
  });
});
