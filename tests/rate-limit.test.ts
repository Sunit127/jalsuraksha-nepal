import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("rateLimitLocal", () => {
  it("allows up to the limit, then refuses until the window ends", async () => {
    const { rateLimitLocal } = await import("@/lib/utilities/rate-limit");
    const t0 = 1_000_000;
    expect(rateLimitLocal("k", 2, 60_000, t0).ok).toBe(true);
    expect(rateLimitLocal("k", 2, 60_000, t0 + 1).ok).toBe(true);
    const third = rateLimitLocal("k", 2, 60_000, t0 + 2);
    expect(third.ok).toBe(false);
    expect(third.retryAfterS).toBe(60);
    expect(rateLimitLocal("k", 2, 60_000, t0 + 60_001).ok).toBe(true);
  });
});

describe("rateLimit with Upstash", () => {
  async function load() {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io/");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    return import("@/lib/utilities/rate-limit");
  }

  it("uses the shared counter and its TTL", async () => {
    const { rateLimit, sharedRateLimitConfigured } = await load();
    expect(sharedRateLimitConfigured()).toBe(true);
    const calls: { url: string; body: unknown }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      const count = calls.length;
      return new Response(JSON.stringify([{ result: count }, { result: count === 1 ? 1 : 0 }, { result: 42_000 }]));
    }) as unknown as typeof fetch;
    expect((await rateLimit("sos:u:1", 1, 60_000, fetchImpl)).ok).toBe(true);
    const second = await rateLimit("sos:u:1", 1, 60_000, fetchImpl);
    expect(second).toEqual({ ok: false, retryAfterS: 42 });
    expect(calls[0].url).toBe("https://example.upstash.io/pipeline");
    expect(calls[0].body).toEqual([["INCR", "rl:sos:u:1"], ["PEXPIRE", "rl:sos:u:1", "60000", "NX"], ["PTTL", "rl:sos:u:1"]]);
  });

  it("fails open to the in-memory counter when Redis is down", async () => {
    const { rateLimit } = await load();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect((await rateLimit("x", 1, 60_000, down)).ok).toBe(true);
    expect((await rateLimit("x", 1, 60_000, down)).ok).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
